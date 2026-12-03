import * as stylex from "@stylexjs/stylex";
import { Option, Predicate } from "effect";
import type { Renderer, View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button as KitButton } from "effect/ui/kit";
import type { AvatarItem } from "./Avatar.ts";
import { Avatar, InitialAvatar } from "./Avatar.ts";
import { className } from "./className.ts";
import type { Block } from "./markdown.ts";
import { CompactMarkdownView } from "./MarkdownView.ts";
import { color, font, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  thread: {
    gap: space.sm,
    outline: "none",
    paddingBlock: space.md,
    paddingInline: space.md,
    display: "flex",
    flexDirection: "column",
    borderBottomColor: color.border,
    borderBottomStyle: { default: "solid", ":last-child": "none" },
    borderBottomWidth: size.hairline,
    minWidth: space.none,
  },
  header: {
    gap: space.xs,
    alignItems: "flex-start",
    display: "flex",
    minWidth: space.none,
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
    display: "-webkit-box",
    flexGrow: 1,
    fontFamily: font.sans,
    fontSize: font.sizeXs,
    lineHeight: font.lineTight,
    overflowWrap: "anywhere",
    textAlign: "start",
    marginTop: space.xs,
    minWidth: space.none,
  },
  selectable: {
    cursor: "pointer",
  },
  detached: {
    borderColor: color.border,
    color: color.faint,
  },
  actions: {
    gap: space.xxs,
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
  },
  note: {
    margin: space.none,
    color: color.faint,
    fontSize: font.sizeXs,
    fontStyle: "italic",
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

type ThreadCommentBody =
  | { readonly _tag: "Plain"; readonly text: string }
  | { readonly _tag: "Markdown"; readonly blocks: ReadonlyArray<Block> };

/** Who wrote a comment: a picture, or the first letter of a name that has none. */
type ThreadFace =
  | { readonly _tag: "Picture"; readonly item: AvatarItem }
  | { readonly _tag: "Initial"; readonly name: string };

export interface ThreadComment {
  readonly id: string;
  readonly author: string;
  readonly face: ThreadFace;
  /** A short time for the byline; `fullTime` is reachable on hover. */
  readonly time: string;
  readonly fullTime: string;
  readonly dateTime: string;
  readonly body: ThreadCommentBody;
}

interface QuoteOptions<M> {
  readonly quote: string;
  readonly maybeNote: Option.Option<string>;
  readonly maybeOnSelect: Option.Option<M>;
}

const QuoteView = <M>(h: Html.H<M>, options: QuoteOptions<M>) => {
  const look = className(
    styles.quote,
    Option.isSome(options.maybeOnSelect) && styles.selectable,
    Option.isSome(options.maybeNote) && styles.detached,
  );

  return Option.match(options.maybeOnSelect, {
    onNone: () => h.blockquote.attr("title", options.quote).class(look).children(options.quote),
    onSome: (onSelect) =>
      KitButton(h, { props: {}, onPress: onSelect })
        .attr("title", options.quote)
        .class(look)
        .children(options.quote),
  });
};

const FaceView = <M>(h: Html.H<M>, comment: ThreadComment) =>
  Predicate.isTagged(comment.face, "Picture")
    ? Avatar(h, comment.face.item)
    : InitialAvatar(h, { name: comment.face.name, label: comment.author });

const BodyView = <M>(h: Html.H<M>, body: ThreadCommentBody): View.Content<M> =>
  Predicate.isTagged(body, "Plain")
    ? h.p.class(className(styles.plain)).children(body.text)
    : CompactMarkdownView(h, body.blocks);

const CommentView = <M>(h: Html.H<M>, comment: ThreadComment) =>
  h.li
    .key(comment.id)
    .class(className(styles.comment))
    .children(
      h.div.class(className(styles.face)).children(FaceView(h, comment)),
      h.p
        .class(className(styles.byline))
        .children(
          h.span
            .attr("title", comment.author)
            .class(className(styles.author))
            .children(comment.author),
          h.time
            .attrs({ datetime: comment.dateTime, title: comment.fullTime })
            .class(className(styles.time))
            .children(comment.time),
        ),
      h.div.class(className(styles.body)).children(BodyView(h, comment.body)),
    );

/**
 * A comment thread: the quoted text and the thread's actions on top, then every comment in one
 * row layout (face, name, time, body), then what goes under it, such as a reply field.
 */
export const CommentThread = <M, A extends View.Input<M, unknown>, F extends View.Children<M>>(
  h: Html.H<M>,
  options: QuoteOptions<M> & {
    readonly maybeRef: Option.Option<Renderer.Ref<HTMLElement>>;
    readonly label: string;
    readonly actions: A;
    readonly comments: ReadonlyArray<ThreadComment>;
    readonly maybeStatus: Option.Option<string>;
    readonly footer: F;
  },
) => {
  const thread = Option.match(options.maybeRef, {
    onNone: () => h.article,
    onSome: (ref) => h.article.ref(ref).attr("tabindex", "-1"),
  });

  return thread
    .attrs({ "aria-label": options.label })
    .class(className(styles.thread))
    .children(
      h.div
        .class(className(styles.header))
        .children(
          QuoteView(h, options),
          h.div.class(className(styles.actions)).children(options.actions),
        ),
      Option.match(options.maybeNote, {
        onNone: () => null,
        onSome: (note) => h.p.class(className(styles.note)).children(note),
      }),
      options.comments.length === 0
        ? null
        : h.ol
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
