import * as stylex from "@stylexjs/stylex";
import { Button } from "@foldkit/ui";
import { Option, Predicate } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, radius, shadow, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  card: {
    padding: space.md,
    borderColor: color.border,
    borderRadius: radius.lg,
    borderStyle: "solid",
    borderWidth: size.hairline,
    gap: space.md,
    outline: { default: "none", ":focus-visible": `${size.focusRing} solid ${color.focus}` },
    backgroundColor: color.surface,
    display: "flex",
    flexDirection: "column",
    minWidth: space.none,
  },
  selected: {
    borderColor: color.highlightEdge,
    boxShadow: shadow.composer,
  },
  quote: {
    margin: space.none,
    borderColor: color.highlightEdge,
    borderStyle: "solid",
    borderWidth: space.none,
    outline: { default: "none", ":focus-visible": `${size.focusRing} solid ${color.focus}` },
    overflow: "hidden",
    paddingBlock: space.none,
    paddingInline: space.sm,
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: size.quoteLines,
    backgroundColor: color.transparent,
    borderInlineStartWidth: size.focusRing,
    color: color.muted,
    cursor: "pointer",
    display: "-webkit-box",
    fontFamily: font.sans,
    fontSize: font.sizeSm,
    lineHeight: font.lineTight,
    overflowWrap: "anywhere",
    textAlign: "start",
    whiteSpace: "pre-wrap",
  },
  quoteFull: {
    WebkitLineClamp: "none",
    display: "block",
  },
  detached: {
    borderColor: color.border,
    textDecorationLine: "line-through",
  },
  note: {
    margin: space.none,
    color: color.faint,
    fontSize: font.sizeXs,
  },
  comments: {
    margin: space.none,
    padding: space.none,
    gap: space.md,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
  },
  comment: {
    columnGap: space.sm,
    display: "grid",
    gridTemplateColumns: `${size.crowSmall} minmax(0, 1fr)`,
    rowGap: space.xxs,
  },
  face: {
    gridRow: "span 2",
  },
  byline: {
    margin: space.none,
    gap: space.xs,
    alignItems: "baseline",
    display: "flex",
    fontSize: font.sizeXs,
    lineHeight: font.lineTight,
    minWidth: space.none,
  },
  author: {
    overflow: "hidden",
    color: color.text,
    fontWeight: font.weightSemibold,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    minWidth: space.none,
  },
  time: {
    color: color.faint,
    flexShrink: 0,
    whiteSpace: "nowrap",
  },
  plain: {
    margin: space.none,
    whiteSpace: "pre-wrap",
  },
  status: {
    margin: space.none,
    color: color.muted,
    fontSize: font.sizeXs,
    lineHeight: font.lineTight,
    overflowWrap: "anywhere",
  },
  body: {
    color: color.text,
    fontSize: font.sizeSm,
    lineHeight: font.lineBody,
    overflowWrap: "anywhere",
    minWidth: space.none,
  },
  footer: {
    gap: space.sm,
    display: "flex",
    flexDirection: "column",
  },
});

type QuoteConfig<Message> = Readonly<{
  quote: string;
  isSelected: boolean;
  maybeNote: Option.Option<string>;
  maybeOnSelect: Option.Option<Message>;
}>;

const quoteView = <Message>(config: QuoteConfig<Message>, h: HtmlBuilder<Message>): Html => {
  const look = className(
    styles.quote,
    config.isSelected && styles.quoteFull,
    Option.isSome(config.maybeNote) && styles.detached,
  );

  return Option.match(config.maybeOnSelect, {
    onNone: () => h.blockquote([h.Class(look)], [config.quote]),
    onSome: (onSelect) =>
      Button.view(
        {
          onClick: onSelect,
          toView: (attributes) =>
            h.button(
              [
                ...attributes.button,
                h.Title(config.quote),
                h.AriaPressed(config.isSelected ? "true" : "false"),
                h.Class(look),
              ],
              [config.quote],
            ),
        },
        h,
      ),
  });
};

/** One comment: who wrote it, their face when they have one, when, and what. */
export type ThreadComment = Readonly<{
  id: string;
  author: string;
  maybeFace: Option.Option<Html>;
  time: string;
  /** When, as a machine-readable date for the `time` element. */
  dateTime: string;
  /** What the person typed shows as typed; an Agent's Markdown comes rendered. */
  body: Readonly<{ _tag: "Plain"; text: string }> | Readonly<{ _tag: "Rich"; html: Html }>;
}>;

/**
 * A comment thread, as a card: the quote it is on, which the person clicks to
 * pick the thread when `maybeOnSelect` has a Message, its comments, a status
 * line, and whatever goes below.
 * Unpicked, a long quote shows its first lines, the rest named on hover; a
 * picked thread shows all of it. `maybeNote` says why the quote is crossed out.
 */
export const commentThread = <Message>(
  config: Readonly<{
    id: string;
    label: string;
    quote: string;
    isSelected: boolean;
    maybeNote: Option.Option<string>;
    comments: ReadonlyArray<ThreadComment>;
    /** A line on what is happening to the thread now, such as an Agent replying. */
    maybeStatus: Option.Option<string>;
    footer: ReadonlyArray<Html>;
    maybeOnSelect: Option.Option<Message>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.article(
    [
      h.Id(config.id),
      h.AriaLabel(config.label),
      h.Class(className(styles.card, config.isSelected && styles.selected)),
    ],
    [
      quoteView(config, h),
      ...Option.match(config.maybeNote, {
        onNone: () => [],
        onSome: (note) => [h.p([h.Class(className(styles.note))], [note])],
      }),
      h.ol(
        [h.Class(className(styles.comments))],
        config.comments.map((comment) =>
          h.keyed("li")(
            comment.id,
            [h.Class(className(styles.comment))],
            [
              h.div([h.Class(className(styles.face))], Option.toArray(comment.maybeFace)),
              h.p(
                [h.Class(className(styles.byline))],
                [
                  h.span(
                    [h.Title(comment.author), h.Class(className(styles.author))],
                    [comment.author],
                  ),
                  h.time(
                    [h.Datetime(comment.dateTime), h.Class(className(styles.time))],
                    [comment.time],
                  ),
                ],
              ),
              h.div(
                [h.Class(className(styles.body))],
                [
                  Predicate.isTagged(comment.body, "Plain")
                    ? h.p([h.Class(className(styles.plain))], [comment.body.text])
                    : comment.body.html,
                ],
              ),
            ],
          ),
        ),
      ),
      ...Option.match(config.maybeStatus, {
        onNone: () => [],
        onSome: (status) => [h.p([h.Role("status"), h.Class(className(styles.status))], [status])],
      }),
      ...(config.footer.length === 0
        ? []
        : [h.div([h.Class(className(styles.footer))], config.footer)]),
    ],
  );
