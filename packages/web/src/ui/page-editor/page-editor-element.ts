import { Option } from "effect";
import type { EditorLabels, PageEditorSession } from "./crepe-session.ts";
import type { MentionAgent } from "./mentions.ts";
import { pageEditorElement } from "./page-editor.ts";

const changedMarkdown: keyof typeof pageEditorElement.events = "changed-markdown";

/**
 * A Markdown editor for one Page, built on Milkdown Crepe, which it loads on
 * first use. Properties: `markdown`, `agents` (suggested on `@`), `label` and
 * `placeholder`. It sends `changed-markdown` with `{ markdown }` after each of
 * the person's edits, and never for text it is given: a new `markdown` that
 * differs from the text it last sent replaces what it shows.
 */
class CawPageEditor extends HTMLElement {
  /** The Markdown the element was last given or last sent. */
  #markdown = "";
  #agents: ReadonlyArray<MentionAgent> = [];
  #labels: EditorLabels = { label: "", placeholder: "" };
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
          onChange: (markdown) => this.#changed(markdown),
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
    this.dispatchEvent(new CustomEvent(changedMarkdown, { detail: { markdown } }));
  }
}

/** Registers `<caw-page-editor>` with the browser; registering it again does nothing. */
export const registerPageEditor = (registry: CustomElementRegistry): void => {
  if (registry.get(pageEditorElement.tag) === undefined) {
    registry.define(pageEditorElement.tag, CawPageEditor);
  }
};
