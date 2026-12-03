import { CommentAnchor, ThreadId } from "@caw/plugin-web/page-comment";
import { Option, Schema } from "effect";
import { UiSchema } from "effect/ui";
import type { ApiProblem } from "#domain/apiProblem";
import { isSending, Send, sendableText } from "./commentDrafts.ts";

/**
 * Where the pointer is while a thread peeks: on its highlight, on the panel, or gone from both,
 * in which case the peek closes after a grace delay.
 */
const PeekPointer = Schema.Literals(["OnHighlight", "OnPanel", "Away"]);

export const ResolvedList = Schema.Literals(["Collapsed", "Expanded"]);

export type ResolvedList = typeof ResolvedList.Type;

/** What the panel shows once the person has pinned it open. */
export const PinnedView = UiSchema.TaggedEnum({
  AllThreads: { resolved: ResolvedList },
  Thread: { threadId: ThreadId },
  NewComment: { anchor: CommentAnchor, text: Schema.String, send: Send },
});

export type PinnedView = typeof PinnedView.Type;

/**
 * The comments panel beside a Page. It is closed until the person needs it: hovering a
 * highlight waits a moment (`Hovering`), then shows its thread (`Peeking`) until the pointer
 * leaves both. Clicking pins it open (`Pinned`) until the person closes it.
 */
export const CommentPanel = UiSchema.TaggedEnum({
  Closed: {},
  Hovering: { threadId: ThreadId },
  Peeking: { threadId: ThreadId, pointer: PeekPointer },
  Pinned: { view: PinnedView },
});

export type CommentPanel = typeof CommentPanel.Type;

type NewComment = Extract<PinnedView, { readonly _tag: "NewComment" }>;

const newCommentOf = (panel: CommentPanel): Option.Option<NewComment> =>
  CommentPanel.guards.Pinned(panel) && PinnedView.guards.NewComment(panel.view)
    ? Option.some(panel.view)
    : Option.none();

/** Whether a comment is on its way, which nothing may close or replace. */
const isSendingComment = (panel: CommentPanel): boolean =>
  Option.exists(newCommentOf(panel), ({ send }) => isSending(send));

const pinned = (view: PinnedView): CommentPanel => CommentPanel.Pinned({ view });

const allThreads = pinned(PinnedView.AllThreads({ resolved: "Collapsed" }));

/** The thread the panel shows on its own, which the editor emphasizes. */
export const shownThread = (panel: CommentPanel): Option.Option<ThreadId> =>
  CommentPanel.match(panel, {
    Closed: () => Option.none(),
    Hovering: () => Option.none(),
    Peeking: ({ threadId }) => Option.some(threadId),
    Pinned: ({ view }) =>
      PinnedView.guards.Thread(view) ? Option.some(view.threadId) : Option.none(),
  });

/** The pointer reached a thread's highlight. Only an open thread peeks. */
export const hoveredHighlight = (
  panel: CommentPanel,
  threadId: ThreadId,
  openThreads: ReadonlyArray<ThreadId>,
): CommentPanel => {
  if (!openThreads.includes(threadId)) {
    return panel;
  }

  return CommentPanel.match(panel, {
    Closed: () => CommentPanel.Hovering({ threadId }),
    Hovering: () => CommentPanel.Hovering({ threadId }),
    Peeking: () => CommentPanel.Peeking({ threadId, pointer: "OnHighlight" }),
    Pinned: () => panel,
  });
};

export const leftHighlight = (panel: CommentPanel, threadId: ThreadId): CommentPanel =>
  CommentPanel.match(panel, {
    Closed: () => panel,
    Hovering: (hovering) => (hovering.threadId === threadId ? CommentPanel.Closed() : panel),
    Peeking: (peeking) =>
      peeking.threadId === threadId && peeking.pointer === "OnHighlight"
        ? CommentPanel.Peeking({ threadId, pointer: "Away" })
        : panel,
    Pinned: () => panel,
  });

export const elapsedHoverDelay = (panel: CommentPanel): CommentPanel =>
  CommentPanel.guards.Hovering(panel)
    ? CommentPanel.Peeking({ threadId: panel.threadId, pointer: "OnHighlight" })
    : panel;

export const elapsedPeekGrace = (panel: CommentPanel): CommentPanel =>
  CommentPanel.guards.Peeking(panel) && panel.pointer === "Away" ? CommentPanel.Closed() : panel;

export const enteredPanel = (panel: CommentPanel): CommentPanel =>
  CommentPanel.guards.Peeking(panel)
    ? CommentPanel.Peeking({ threadId: panel.threadId, pointer: "OnPanel" })
    : panel;

export const leftPanel = (panel: CommentPanel): CommentPanel =>
  CommentPanel.guards.Peeking(panel) && panel.pointer === "OnPanel"
    ? CommentPanel.Peeking({ threadId: panel.threadId, pointer: "Away" })
    : panel;

/** The person pressed or focused something in a peek: they mean to use it, so it stays. */
export const engagedPeek = (panel: CommentPanel): CommentPanel =>
  CommentPanel.guards.Peeking(panel)
    ? pinned(PinnedView.Thread({ threadId: panel.threadId }))
    : panel;

/** Opens an open thread pinned: from its highlight, or from the list. */
export const pickedThread = (
  panel: CommentPanel,
  threadId: ThreadId,
  openThreads: ReadonlyArray<ThreadId>,
): CommentPanel =>
  isSendingComment(panel) || !openThreads.includes(threadId)
    ? panel
    : pinned(PinnedView.Thread({ threadId }));

/** The Comments button: opens the whole list, or closes it when it is open. */
export const toggledAllThreads = (panel: CommentPanel): CommentPanel => {
  if (isSendingComment(panel)) {
    return panel;
  }

  return CommentPanel.guards.Pinned(panel) && PinnedView.guards.AllThreads(panel.view)
    ? CommentPanel.Closed()
    : allThreads;
};

export const wentBackToAllThreads = (panel: CommentPanel): CommentPanel =>
  CommentPanel.guards.Pinned(panel) && PinnedView.guards.Thread(panel.view) ? allThreads : panel;

/** The close button or Escape. A comment on its way keeps the panel open until it lands. */
export const closedPanel = (panel: CommentPanel): CommentPanel =>
  isSendingComment(panel) ? panel : CommentPanel.Closed();

export const toggledResolved = (panel: CommentPanel, resolved: ResolvedList): CommentPanel =>
  CommentPanel.guards.Pinned(panel) && PinnedView.guards.AllThreads(panel.view)
    ? pinned(PinnedView.AllThreads({ resolved }))
    : panel;

/** A thread was resolved: the panel stops showing it on its own. */
export const resolvedThread = (panel: CommentPanel, threadId: ThreadId): CommentPanel =>
  CommentPanel.match(panel, {
    Closed: () => panel,
    Hovering: (hovering) => (hovering.threadId === threadId ? CommentPanel.Closed() : panel),
    Peeking: (peeking) => (peeking.threadId === threadId ? CommentPanel.Closed() : panel),
    Pinned: ({ view }) =>
      PinnedView.guards.Thread(view) && view.threadId === threadId ? allThreads : panel,
  });

/**
 * The person chose Comment on selected text. A comment being written moves to the new text and
 * keeps what was typed; one on its way waits.
 */
export const requestedComment = (
  panel: CommentPanel,
  anchor: CommentAnchor,
): Option.Option<CommentPanel> => {
  if (isSendingComment(panel)) {
    return Option.none();
  }

  const text = Option.match(newCommentOf(panel), { onNone: () => "", onSome: (open) => open.text });

  return Option.some(pinned(PinnedView.NewComment({ anchor, text, send: Send.Writing() })));
};

const writing = (panel: CommentPanel): Option.Option<NewComment> =>
  Option.filter(newCommentOf(panel), ({ send }) => !isSending(send));

const sending = (panel: CommentPanel): Option.Option<NewComment> =>
  Option.filter(newCommentOf(panel), ({ send }) => isSending(send));

export const editedComment = (panel: CommentPanel, value: string): Option.Option<CommentPanel> =>
  Option.map(writing(panel), ({ anchor }) =>
    pinned(PinnedView.NewComment({ anchor, text: value, send: Send.Writing() })),
  );

export const submittedComment = (
  panel: CommentPanel,
): Option.Option<{
  readonly next: CommentPanel;
  readonly anchor: CommentAnchor;
  readonly text: string;
}> =>
  Option.flatMap(writing(panel), ({ anchor, text }) =>
    Option.map(sendableText(text), (trimmed) => ({
      next: pinned(PinnedView.NewComment({ anchor, text, send: Send.Sending() })),
      anchor,
      text: trimmed,
    })),
  );

/** The new thread exists: the panel stays open on it. */
export const startedThread = (
  panel: CommentPanel,
  threadId: ThreadId,
): Option.Option<CommentPanel> =>
  Option.map(sending(panel), () => pinned(PinnedView.Thread({ threadId })));

export const failedThread = (
  panel: CommentPanel,
  problem: ApiProblem,
): Option.Option<CommentPanel> =>
  Option.map(sending(panel), ({ anchor, text }) =>
    pinned(PinnedView.NewComment({ anchor, text, send: Send.Failed({ problem }) })),
  );
