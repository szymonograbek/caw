import * as stylex from "@stylexjs/stylex";
import { Option, Predicate } from "effect";
import type { Renderer, View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button as KitButton } from "effect/ui/kit";
import type { AvatarItem } from "./Avatar.ts";
import { Avatar } from "./Avatar.ts";
import { className } from "./className.ts";
import type { Block } from "./markdown.ts";
import { MarkdownView } from "./MarkdownView.ts";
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

export type ThreadCommentBody =
  | { readonly _tag: "Plain"; readonly text: string }
  | { readonly _tag: "Markdown"; readonly blocks: ReadonlyArray<Block> };

export interface ThreadComment {
  readonly id: string;
  readonly author: string;
  readonly maybeFace: Option.Option<AvatarItem>;
  readonly time: string;
  readonly dateTime: string;
  readonly body: ThreadCommentBody;
}

interface QuoteOptions<M> {
  readonly quote: string;
  readonly isSelected: boolean;
  readonly maybeNote: Option.Option<string>;
  readonly maybeOnSelect: Option.Option<M>;
}

const QuoteView = <M>(h: Html.H<M>, options: QuoteOptions<M>) => {
  const look = className(
    styles.quote,
    options.isSelected && styles.quoteFull,
    Option.isSome(options.maybeNote) && styles.detached,
  );

  return Option.match(options.maybeOnSelect, {
    onNone: () => h.blockquote.class(look).children(options.quote),
    onSome: (onSelect) =>
      KitButton(h, { props: {}, onPress: onSelect })
        .attrs({ title: options.quote, "aria-pressed": options.isSelected ? "true" : "false" })
        .class(look)
        .children(options.quote),
  });
};

const BodyView = <M>(h: Html.H<M>, body: ThreadCommentBody): View.Content<M> =>
  Predicate.isTagged(body, "Plain")
    ? h.p.class(className(styles.plain)).children(body.text)
    : MarkdownView(h, body.blocks);

const CommentView = <M>(h: Html.H<M>, comment: ThreadComment) =>
  h.li
    .key(comment.id)
    .class(className(styles.comment))
    .children(
      h.div
        .class(className(styles.face))
        .children(Option.map(comment.maybeFace, (face) => Avatar(h, face)).pipe(Option.getOrNull)),
      h.p
        .class(className(styles.byline))
        .children(
          h.span
            .attr("title", comment.author)
            .class(className(styles.author))
            .children(comment.author),
          h.time
            .attr("datetime", comment.dateTime)
            .class(className(styles.time))
            .children(comment.time),
        ),
      h.div.class(className(styles.body)).children(BodyView(h, comment.body)),
    );

export const CommentThread = <M, F extends View.Children<M>>(
  h: Html.H<M>,
  options: QuoteOptions<M> & {
    readonly maybeRef: Option.Option<Renderer.Ref<HTMLElement>>;
    readonly label: string;
    readonly comments: ReadonlyArray<ThreadComment>;
    readonly maybeStatus: Option.Option<string>;
    readonly footer: F;
  },
) => {
  const card = Option.match(options.maybeRef, {
    onNone: () => h.article,
    onSome: (ref) => h.article.ref(ref).attr("tabindex", "-1"),
  });

  return card
    .attrs({ "aria-label": options.label })
    .class(className(styles.card, options.isSelected && styles.selected))
    .children(
      QuoteView(h, options),
      Option.match(options.maybeNote, {
        onNone: () => null,
        onSome: (note) => h.p.class(className(styles.note)).children(note),
      }),
      h.ol
        .class(className(styles.comments))
        .children(options.comments.map((comment) => CommentView(h, comment))),
      Option.match(options.maybeStatus, {
        onNone: () => null,
        onSome: (status) =>
          h.p.attrs({ role: "status" }).class(className(styles.status)).children(status),
      }),
      h.div.class(className(styles.footer)).children(options.footer),
    );
};
