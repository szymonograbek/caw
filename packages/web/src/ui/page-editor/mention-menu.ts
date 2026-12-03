import * as stylex from "@stylexjs/stylex";
import { Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";
import { Option } from "effect";
import { className } from "../class-name.ts";
import { color, font, layer, radius, shadow, size, space } from "../tokens.stylex.ts";
import type { MentionAgent } from "./mentions.ts";
import { mentionMatches, mentionQuery } from "./mentions.ts";

const styles = stylex.create({
  menu: {
    padding: space.xs,
    borderColor: color.border,
    borderRadius: radius.md,
    borderStyle: "solid",
    borderWidth: size.hairline,
    backgroundColor: color.surface,
    boxShadow: shadow.dialog,
    display: "flex",
    flexDirection: "column",
    fontFamily: font.sans,
    position: "absolute",
    zIndex: layer.popover,
    maxWidth: size.dialog,
    minWidth: size.tileMin,
  },
  option: {
    borderRadius: radius.sm,
    paddingBlock: space.xs,
    paddingInline: space.sm,
    color: color.text,
    columnGap: space.sm,
    cursor: "pointer",
    display: "flex",
    flexWrap: "wrap",
    fontSize: font.sizeSm,
    lineHeight: font.lineTight,
  },
  /** The `hidden` attribute alone loses to the menu's own `display`, which would leave an empty box. */
  closed: {
    display: "none",
  },
  active: {
    backgroundColor: color.selected,
  },
  name: {
    fontWeight: font.weightMedium,
  },
  handle: {
    color: color.muted,
  },
  description: {
    overflow: "hidden",
    color: color.muted,
    flexBasis: size.full,
    fontSize: font.sizeXs,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

/** A mention being typed: where its `@` starts, the cursor, and the Agents it suggests. */
type Typed = Readonly<{
  from: number;
  to: number;
  matches: ReadonlyArray<MentionAgent>;
}>;

const typedAt = (view: EditorView, agents: ReadonlyArray<MentionAgent>): Option.Option<Typed> => {
  const { selection } = view.state;

  const isTypingText =
    view.hasFocus() &&
    selection instanceof TextSelection &&
    selection.empty &&
    selection.$from.parent.type.spec.code !== true;

  if (!isTypingText) {
    return Option.none();
  }

  const { $from } = selection;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "￼");

  return mentionQuery(before).pipe(
    Option.map((query) => ({
      from: $from.pos - query.length - 1,
      to: $from.pos,
      matches: mentionMatches(agents, query),
    })),
    Option.filter((typed) => typed.matches.length > 0),
  );
};

const optionView = (agent: MentionAgent, isActive: boolean, onChoose: () => void) => {
  const option = document.createElement("div");
  option.setAttribute("role", "option");
  option.setAttribute("aria-selected", String(isActive));
  option.className = isActive ? className(styles.option, styles.active) : className(styles.option);

  const name = document.createElement("span");
  name.className = className(styles.name);
  name.textContent = agent.name;
  const handle = document.createElement("span");
  handle.className = className(styles.handle);
  handle.textContent = `@${agent.handle}`;
  option.append(name, handle);

  Option.map(agent.description, (text) => {
    const description = document.createElement("span");
    description.className = className(styles.description);
    description.textContent = text;
    option.append(description);
  });

  // Choosing on mousedown keeps the focus, and with it the cursor, in the editor.
  option.addEventListener("mousedown", (event) => {
    event.preventDefault();
    onChoose();
  });

  return option;
};

/**
 * Suggests Agents while the person types `@` and the start of a handle, and
 * puts `@handle` in the text for the one they pick with Enter, Tab or a click.
 * Escape closes the suggestions until the cursor leaves that mention.
 */
export const mentionMenu = (agents: () => ReadonlyArray<MentionAgent>) =>
  $prose(() => {
    const menu = document.createElement("div");
    menu.setAttribute("role", "listbox");

    const show = (isOpen: boolean) => {
      menu.hidden = !isOpen;
      menu.className = className(styles.menu, !isOpen && styles.closed);
    };

    show(false);

    let maybeTyped = Option.none<Typed>();
    let active = 0;
    let maybeDismissedAt = Option.none<number>();

    const choose = (view: EditorView, typed: Typed, agent: MentionAgent) => {
      view.dispatch(view.state.tr.insertText(`@${agent.handle} `, typed.from, typed.to));
      view.focus();
    };

    const render = (view: EditorView) => {
      if (Option.isNone(maybeTyped)) {
        show(false);
        menu.replaceChildren();

        return;
      }

      const typed = maybeTyped.value;
      menu.replaceChildren(
        ...typed.matches.map((agent, index) =>
          optionView(agent, index === active, () => choose(view, typed, agent)),
        ),
      );

      // The menu sits under the `@`, measured in the editor's own box, which it scrolls with.
      const root = menu.offsetParent ?? view.dom;
      const anchor = view.coordsAtPos(typed.from);
      const origin = root.getBoundingClientRect();
      menu.style.left = `${anchor.left - origin.left}px`;
      menu.style.top = `${anchor.bottom - origin.top}px`;
      show(true);
    };

    const refresh = (view: EditorView) => {
      const next = typedAt(view, agents());

      const isSameMention = (typed: Typed) =>
        Option.exists(maybeTyped, (current) => current.from === typed.from);

      // A dismissal lasts while the cursor stays in that mention.
      maybeDismissedAt = Option.filter(maybeDismissedAt, (at) =>
        Option.exists(next, (typed) => typed.from === at),
      );

      const shown = Option.filter(
        next,
        (typed) => !Option.exists(maybeDismissedAt, (at) => at === typed.from),
      );

      active = Option.match(shown, {
        onNone: () => 0,
        onSome: (typed) => (isSameMention(typed) ? Math.min(active, typed.matches.length - 1) : 0),
      });
      maybeTyped = shown;
      render(view);
    };

    const handleKey = (view: EditorView, event: KeyboardEvent): boolean => {
      if (Option.isNone(maybeTyped)) {
        return false;
      }

      const typed = maybeTyped.value;
      const count = typed.matches.length;
      const chosen = typed.matches[active];

      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        active = (active + (event.key === "ArrowDown" ? 1 : count - 1)) % count;
        render(view);

        return true;
      }

      if ((event.key === "Enter" || event.key === "Tab") && chosen !== undefined) {
        choose(view, typed, chosen);

        return true;
      }

      if (event.key === "Escape") {
        maybeDismissedAt = Option.some(typed.from);
        maybeTyped = Option.none();
        render(view);

        return true;
      }

      return false;
    };

    return new Plugin({
      key: new PluginKey("caw-mention-menu"),
      view: (view) => {
        (view.dom.parentElement ?? view.dom).append(menu);

        return { update: refresh, destroy: () => menu.remove() };
      },
      props: {
        handleKeyDown: handleKey,
        handleDOMEvents: {
          blur: (view) => {
            refresh(view);

            return false;
          },
        },
      },
    });
  });
