import * as stylex from "@stylexjs/stylex";
import { Disclosure } from "@foldkit/ui";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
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

/** A titled group the person shows or hides, such as finished items. */
export const disclosureSection = <Message>(
  config: Readonly<{
    id: string;
    title: string;
    isOpen: boolean;
    onToggle: (isOpen: boolean) => Message;
    children: ReadonlyArray<Html>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  Disclosure.view(
    {
      id: config.id,
      isOpen: config.isOpen,
      onToggle: config.onToggle,
      toView: (attributes) =>
        h.section(
          [h.Class(className(styles.section))],
          [
            h.button([...attributes.button, h.Class(className(styles.toggle))], [config.title]),
            h.div(
              [...attributes.panel, h.Class(className(styles.panel))],
              config.isOpen ? config.children : [],
            ),
          ],
        ),
    },
    h,
  );
