import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  bar: {
    gap: space.sm,
    paddingInline: space.lg,
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
    minHeight: space.huge,
  },
  title: {
    margin: space.none,
    overflow: "hidden",
    flexGrow: 1,
    fontSize: font.sizeMd,
    fontWeight: font.weightMedium,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    minWidth: space.none,
  },
  status: {
    gap: space.xs,
    alignItems: "center",
    color: color.muted,
    display: "flex",
    flexShrink: 0,
    fontSize: font.sizeXs,
  },
  statusDot: {
    borderRadius: radius.full,
    backgroundColor: color.danger,
    height: size.dot,
    width: size.dot,
  },
});

export const TopBar = <M, A extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly title: string;
    readonly maybeStatus: Option.Option<string>;
    readonly actions: A;
  },
) =>
  h.header.class(className(styles.bar)).children(
    h.h1.attr("title", options.title).class(className(styles.title)).children(options.title),
    Option.match(options.maybeStatus, {
      onNone: () => null,
      onSome: (status) =>
        h.p
          .attr("role", "status")
          .class(className(styles.status))
          .children(h.span.class(className(styles.statusDot)), status),
    }),
    options.actions,
  );
