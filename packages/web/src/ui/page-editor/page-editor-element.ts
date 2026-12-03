import { Option } from "effect";
import type { EditorLabels, PageEditorSession } from "./crepe-session.ts";
import type { Highlight } from "./highlights.ts";
import type { MentionAgent } from "./mentions.ts";
import { pageEditorElement } from "./page-editor.ts";

type EventName = keyof typeof pageEditorElement.events;

const changedMarkdown: EventName = "changed-markdown";
const requestedComment: EventName = "requested-comment";
const selectedHighlight: EventName = "selected-highlight";
const placedHighlights: EventName = "placed-highlights";

/** Whether two lists mark the same quotes the same way, so the editor need not mark them again. */
const isSameHighlights = (left: ReadonlyArray<Highlight>, right: ReadonlyArray<Highlight>) =>
  left.length === right.length &&
  left.every((highlight, index) => {
    const other = right[index];

    return (
      other !== undefined &&
      highlight.id === other.id &&
      highlight.emphasis === other.emphasis &&
      highlight.anchor.quote === other.anchor.quote &&
      highlight.anchor.prefix === other.anchor.prefix &&
      highlight.anchor.suffix === other.anchor.suffix
    );
  });

/**
 * A Markdown editor for one Page, built on Milkdown Crepe, which it loads on
 * first use. Properties: `markdown`, `agents` (suggested on `@`), `label`,
 * `placeholder`, `highlights` (quotes to mark) and `commentLabel`. It sends
 * `changed-markdown` with `{ markdown }` after each of the person's edits, and
 * never for text it is given: a new `markdown` that differs from the text it
 * last sent replaces what it shows. It sends `requested-comment` with the
 * selection's `{ anchor }`, `selected-highlight` with the `{ id }` of a
 * highlight the person clicked, and `placed-highlights` with the ids of
 * highlights whose quote is gone, whenever those change.
 */
class CawPageEditor extends HTMLElement {
  /** The Markdown the element was last given or last sent. */
  #markdown = "";
  #agents: ReadonlyArray<MentionAgent> = [];
  #labels: EditorLabels = { label: "", placeholder: "" };
  #highlights: ReadonlyArray<Highlight> = [];
  #commentLabel = "";
  #maybeSession = Option.none<PageEditorSession>();
  #connection = new AbortController();

  get markdown(): string {
    return this.#markdown;
  }

  set markdown(value: string) {
    if (value === this.#markdown) {
      return;
    }

    this.#markdown = value;
    Option.map(this.#maybeSession, (session) => session.replace(value));
  }

  get agents(): ReadonlyArray<MentionAgent> {
    return this.#agents;
  }

  set agents(value: ReadonlyArray<MentionAgent>) {
    this.#agents = value;
  }

  get highlights(): ReadonlyArray<Highlight> {
    return this.#highlights;
  }

  set highlights(value: ReadonlyArray<Highlight>) {
    if (isSameHighlights(value, this.#highlights)) {
      return;
    }

    this.#highlights = value;
    Option.map(this.#maybeSession, (session) => session.highlight(value));
  }

  get commentLabel(): string {
    return this.#commentLabel;
  }

  set commentLabel(value: string) {
    this.#commentLabel = value;
  }

  get label(): string {
    return this.#labels.label;
  }

  set label(value: string) {
    this.#relabel({ label: value, placeholder: this.#labels.placeholder });
  }

  get placeholder(): string {
    return this.#labels.placeholder;
  }

  set placeholder(value: string) {
    this.#relabel({ label: this.#labels.label, placeholder: value });
  }

  connectedCallback(): void {
    const connection = new AbortController();
    const opened = this.#markdown;
    this.#connection = connection;

    void import("./crepe-session.ts")
      .then(({ openPageEditor }) =>
        openPageEditor({
          root: this,
          markdown: opened,
          labels: this.#labels,
          agents: () => this.#agents,
          commentLabel: this.#commentLabel,
          onChange: (markdown) => this.#changed(markdown),
          onRequestComment: (anchor) => this.#send(requestedComment, { anchor }),
          onSelectHighlight: (id) => this.#send(selectedHighlight, { id }),
          onPlaceHighlights: (missing) => this.#send(placedHighlights, { missing }),
        }),
      )
      .then((session) => {
        // The element left the page while the editor was being created.
        if (connection.signal.aborted) {
          session.destroy();

          return;
        }

        this.#maybeSession = Option.some(session);
        session.relabel(this.#labels);
        session.highlight(this.#highlights);

        if (this.#markdown !== opened) {
          session.replace(this.#markdown);
        }
      });
  }

  disconnectedCallback(): void {
    this.#connection.abort();
    Option.map(this.#maybeSession, (session) => session.destroy());
    this.#maybeSession = Option.none();
  }

  #relabel(labels: EditorLabels) {
    this.#labels = labels;
    Option.map(this.#maybeSession, (session) => session.relabel(labels));
  }

  #changed(markdown: string) {
    this.#markdown = markdown;
    this.#send(changedMarkdown, { markdown });
  }

  #send<Name extends EventName>(
    name: Name,
    detail: (typeof pageEditorElement.events)[Name]["Type"],
  ) {
    this.dispatchEvent(new CustomEvent(name, { detail }));
  }
}

/** Registers `<caw-page-editor>` with the browser; registering it again does nothing. */
export const registerPageEditor = (registry: CustomElementRegistry): void => {
  if (registry.get(pageEditorElement.tag) === undefined) {
    registry.define(pageEditorElement.tag, CawPageEditor);
  }
};
