import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Collapsible } from "effect/ui/kit";
import { className } from "./className.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  section: {
    gap: space.sm,
    display: "flex",
    flexDirection: "column",
  },
  toggle: {
    borderRadius: radius.sm,
    borderStyle: "none",
    outline: { default: "none", ":focus-visible": `${size.focusRing} solid ${color.focus}` },
    paddingBlock: space.xs,
    paddingInline: space.xs,
    alignSelf: "flex-start",
    backgroundColor: { default: color.transparent, ":hover": color.hover },
    color: color.muted,
    cursor: "pointer",
    fontFamily: font.sans,
    fontSize: font.sizeSm,
    fontWeight: font.weightMedium,
  },
  panel: {
    gap: space.md,
    display: "flex",
    flexDirection: "column",
  },
});

export const DisclosureSection = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly key: string;
    readonly title: string;
    readonly isOpen: boolean;
    readonly onToggle: (isOpen: boolean) => M;
    readonly children: C;
  },
) =>
  Collapsible(h, {
    key: options.key,
    props: { open: options.isOpen, keepMounted: "css" },
    onEmit: {
      Toggled: ({ open }) => options.onToggle(open),
      Settled: () => undefined,
    },
    view: (collapsible) =>
      collapsible
        .root(h.section.class(className(styles.section)))
        .children(
          collapsible.trigger(h.button.class(className(styles.toggle))).children(options.title),
          collapsible
            .panel(h.div.class(className(styles.panel)))
            ?.children(options.isOpen ? options.children : null),
        ),
  });
