import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { color, font, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  bar: {
    gap: space.md,
    paddingBlock: space.md,
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
    paddingInlineEnd: space.md,
    paddingInlineStart: space.lg,
  },
  text: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: space.none,
  },
  title: {
    margin: space.none,
    overflow: "hidden",
    fontSize: font.sizeMd,
    fontWeight: font.weightSemibold,
    lineHeight: font.lineTight,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  subtitle: {
    margin: space.none,
    overflow: "hidden",
    color: color.muted,
    fontSize: font.sizeSm,
    lineHeight: font.lineTight,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  status: {
    color: color.muted,
    flexShrink: 0,
    fontSize: font.sizeXs,
  },
  actions: {
    gap: space.xxs,
    display: "flex",
    flexShrink: 0,
  },
});

export const SheetHeader = <M, F extends View.Input<M, unknown>, A extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly face: F;
    readonly title: string;
    readonly maybeSubtitle: Option.Option<string>;
    readonly maybeStatus: Option.Option<string>;
    readonly actions: A;
  },
) =>
  h.header.class(className(styles.bar)).children(
    options.face,
    h.div.class(className(styles.text)).children(
      h.h2.attr("title", options.title).class(className(styles.title)).children(options.title),
      Option.match(options.maybeSubtitle, {
        onNone: () => null,
        onSome: (subtitle) =>
          h.p.attr("title", subtitle).class(className(styles.subtitle)).children(subtitle),
      }),
    ),
    Option.match(options.maybeStatus, {
      onNone: () => null,
      onSome: (status) =>
        h.p.attr("role", "status").class(className(styles.status)).children(status),
    }),
    h.div.class(className(styles.actions)).children(options.actions),
  );
