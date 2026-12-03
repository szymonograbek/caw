import type { PageId } from "@caw/plugin-web/page";
import type { CommentAnchor, CommentThread, ThreadId } from "@caw/plugin-web/page-comment";
import { Option, String } from "effect";
import type { Update } from "foldkit";
import { modifyFields } from "foldkit/struct";
import type { ApiProblem } from "../../../runtime/api-problem.ts";
import type { CawApi } from "../../../runtime/caw-api.ts";
import type { RefreshStep } from "../../../shared/refresh.ts";
import { Refresh, requestRefresh, settleRefresh } from "../../../shared/refresh.ts";
import {
  FocusComposer,
  FocusThread,
  LoadThreads,
  ReopenThread,
  ResolveThread,
  SendReply,
  StartThread,
} from "./command.ts";
import { Message } from "./message.ts";
import type { Model, ReplyDraft } from "./model.ts";
import { Composer, isOpen, replyOf, Send, StatusChange, statusChangeOf, Threads } from "./model.ts";

type Return = Update.Return<Model, Message, CawApi>;

/** Opens the comments of a Page: its threads show once they load. */
export const init = (pageId: PageId): Return => ({
  model: {
    pageId,
    threads: Threads.Loading(),
    composer: Composer.Closed(),
    replies: [],
    statusChanges: [],
    maybeSelected: Option.none(),
    resolvedList: "Collapsed",
    detached: [],
  },
  commands: [LoadThreads({ pageId })],
});

/** `thread` in place of the one with its id, or added after the rest. */
const upsert = (threads: ReadonlyArray<CommentThread>, thread: CommentThread) =>
  threads.some((current) => current.id === thread.id)
    ? threads.map((current) => (current.id === thread.id ? thread : current))
    : [...threads, thread];

/** Caw answered with `thread` as it is now; before the list loads, the load brings it. */
const withThread = (model: Model, thread: CommentThread): Model =>
  modifyFields(model, {
    threads: (threads) =>
      Threads.match(threads, {
        Loading: () => threads,
        Failed: () => threads,
        Loaded: ({ threads: loaded, reload }) =>
          Threads.Loaded({ threads: upsert(loaded, thread), reload }),
      }),
  });

const loadedStep = (model: Model, threads: ReadonlyArray<CommentThread>, step: RefreshStep) => ({
  model: modifyFields(model, {
    threads: () => Threads.Loaded({ threads, reload: step.refresh }),
  }),
  commands: step.shouldLoad ? [LoadThreads({ pageId: model.pageId })] : [],
});

/** Caw changed a thread: the threads load again, at most one load at a time. */
export const changed: Update.Step<Model, Message, CawApi> = (model) =>
  Threads.match<Return>(model.threads, {
    Loading: () => ({ model }),
    Failed: () => ({
      model: modifyFields(model, { threads: () => Threads.Loading() }),
      commands: [LoadThreads({ pageId: model.pageId })],
    }),
    Loaded: ({ threads, reload }) => loadedStep(model, threads, requestRefresh(reload)),
  });

const loaded = (model: Model, threads: ReadonlyArray<CommentThread>): Return =>
  Threads.match<Return>(model.threads, {
    Loading: () => loadedStep(model, threads, { refresh: Refresh.Idle(), shouldLoad: false }),
    Failed: () => ({ model }),
    Loaded: ({ reload }) => loadedStep(model, threads, settleRefresh(reload)),
  });

const loadFailed = (model: Model, problem: ApiProblem): Return =>
  Threads.match<Return>(model.threads, {
    Loading: () => ({ model: modifyFields(model, { threads: () => Threads.Failed({ problem }) }) }),
    Failed: () => ({ model }),
    // The threads on screen stay; a load the change made stale runs again.
    Loaded: ({ threads, reload }) => loadedStep(model, threads, settleRefresh(reload)),
  });

const isSending = (send: Send) => Send.guards.Sending(send);

/** The person selected text to comment on: the composer opens on it, keeping any text written. */
export const requestedComment =
  (anchor: CommentAnchor): Update.Step<Model, Message, CawApi> =>
  (model) =>
    Composer.match<Return>(model.composer, {
      Closed: () => ({
        model: modifyFields(model, {
          composer: () => Composer.Open({ anchor, text: "", send: Send.Writing() }),
        }),
        commands: [FocusComposer()],
      }),
      Open: ({ text, send }) =>
        isSending(send)
          ? { model }
          : {
              model: modifyFields(model, {
                composer: () => Composer.Open({ anchor, text, send: Send.Writing() }),
              }),
              commands: [FocusComposer()],
            },
    });

/** Applies `change` to the open composer while nothing is being sent. */
const whileWriting = (
  model: Model,
  change: (open: Readonly<{ anchor: CommentAnchor; text: string }>) => Return,
): Return =>
  Composer.match<Return>(model.composer, {
    Closed: () => ({ model }),
    Open: ({ anchor, text, send }) => (isSending(send) ? { model } : change({ anchor, text })),
  });

const submittedComment = (model: Model): Return =>
  whileWriting(model, ({ anchor, text }) => {
    const trimmed = String.trim(text);

    if (String.isEmpty(trimmed)) {
      return { model };
    }

    return {
      model: modifyFields(model, {
        composer: () => Composer.Open({ anchor, text, send: Send.Sending() }),
      }),
      commands: [StartThread({ pageId: model.pageId, anchor, text: trimmed })],
    };
  });

/** Applies `change` to the composer while it is sending. */
const whileSending = (model: Model, change: (anchor: CommentAnchor, text: string) => Model) =>
  Composer.match<Return>(model.composer, {
    Closed: () => ({ model }),
    Open: ({ anchor, text, send }) =>
      isSending(send) ? { model: change(anchor, text) } : { model },
  });

const startedThread = (model: Model, thread: CommentThread): Return => {
  if (thread.pageId !== model.pageId) {
    return { model };
  }

  return whileSending(model, () =>
    modifyFields(withThread(model, thread), {
      composer: () => Composer.Closed(),
      maybeSelected: () => Option.some(thread.id),
    }),
  );
};

const withReply = (model: Model, threadId: ThreadId, reply: Option.Option<ReplyDraft>) =>
  modifyFields(model, {
    replies: (replies) => [
      ...replies.filter((current) => current.threadId !== threadId),
      ...Option.toArray(reply),
    ],
  });

const updatedReply = (model: Model, threadId: ThreadId, value: string): Return => {
  if (Option.exists(replyOf(model, threadId), (reply) => isSending(reply.send))) {
    return { model };
  }

  return {
    model: withReply(model, threadId, Option.some({ threadId, text: value, send: Send.Writing() })),
  };
};

const submittedReply = (model: Model, threadId: ThreadId): Return =>
  Option.match(replyOf(model, threadId), {
    onNone: () => ({ model }),
    onSome: (reply) => {
      const trimmed = String.trim(reply.text);

      if (isSending(reply.send) || String.isEmpty(trimmed)) {
        return { model };
      }

      return {
        model: withReply(model, threadId, Option.some({ ...reply, send: Send.Sending() })),
        commands: [SendReply({ threadId, text: trimmed })],
      };
    },
  });

const replyFailed = (model: Model, threadId: ThreadId, problem: ApiProblem): Return =>
  Option.match(replyOf(model, threadId), {
    onNone: () => ({ model }),
    onSome: (reply) =>
      isSending(reply.send)
        ? {
            model: withReply(
              model,
              threadId,
              Option.some({ ...reply, send: Send.Failed({ problem }) }),
            ),
          }
        : { model },
  });

const withStatusChange = (model: Model, threadId: ThreadId, change: Option.Option<StatusChange>) =>
  modifyFields(model, {
    statusChanges: (changes) => [
      ...changes.filter((current) => current.threadId !== threadId),
      ...Option.toArray(change),
    ],
  });

const isChanging = (model: Model, threadId: ThreadId) =>
  Option.exists(statusChangeOf(model, threadId), (change) => !StatusChange.guards.Failed(change));

const resolving = (model: Model, threadId: ThreadId): Return =>
  isChanging(model, threadId)
    ? { model }
    : {
        model: withStatusChange(model, threadId, Option.some(StatusChange.Resolving({ threadId }))),
        commands: [ResolveThread({ threadId })],
      };

const reopening = (model: Model, threadId: ThreadId): Return =>
  isChanging(model, threadId)
    ? { model }
    : {
        model: withStatusChange(model, threadId, Option.some(StatusChange.Reopening({ threadId }))),
        commands: [ReopenThread({ threadId })],
      };

const changedStatus = (model: Model, thread: CommentThread): Return => ({
  model: modifyFields(withStatusChange(withThread(model, thread), thread.id, Option.none()), {
    // A resolved thread leaves the text, so it is no longer the one in view.
    maybeSelected: (selected) =>
      isOpen(thread) ? selected : Option.filter(selected, (id) => id !== thread.id),
  }),
});

const statusChangeFailed = (model: Model, threadId: ThreadId, problem: ApiProblem): Return =>
  isChanging(model, threadId)
    ? {
        model: withStatusChange(
          model,
          threadId,
          Option.some(StatusChange.Failed({ threadId, problem })),
        ),
      }
    : { model };

const select = (model: Model, threadId: ThreadId) =>
  modifyFields(model, { maybeSelected: () => Option.some(threadId) });

/** The person clicked a thread's quote in the Page: the thread comes into view, focused. */
export const clickedHighlight =
  (threadId: ThreadId): Update.Step<Model, Message, CawApi> =>
  (model) => ({
    model: select(model, threadId),
    commands: [FocusThread({ threadId })],
  });

/** The editor found the threads' quotes again; those of `detached` are gone. */
export const placedHighlights =
  (detached: ReadonlyArray<ThreadId>): Update.Step<Model, Message, CawApi> =>
  (model) => ({
    model: modifyFields(model, { detached: () => detached }),
  });

const forThisPage = (model: Model, pageId: PageId, handle: () => Return): Return =>
  pageId === model.pageId ? handle() : { model };

export const update = (model: Model, message: Message): Return =>
  Message.match<Return>(message, {
    SucceededLoadThreads: ({ pageId, threads }) =>
      forThisPage(model, pageId, () => loaded(model, threads)),
    FailedLoadThreads: ({ pageId, problem }) =>
      forThisPage(model, pageId, () => loadFailed(model, problem)),
    ClickedRetryLoadThreads: () =>
      Threads.guards.Failed(model.threads)
        ? {
            model: modifyFields(model, { threads: () => Threads.Loading() }),
            commands: [LoadThreads({ pageId: model.pageId })],
          }
        : { model },
    UpdatedComment: ({ value }) =>
      whileWriting(model, ({ anchor }) => ({
        model: modifyFields(model, {
          composer: () => Composer.Open({ anchor, text: value, send: Send.Writing() }),
        }),
      })),
    SubmittedComment: () => submittedComment(model),
    ClickedCancelComment: () =>
      whileWriting(model, () => ({
        model: modifyFields(model, { composer: () => Composer.Closed() }),
      })),
    SucceededStartThread: ({ thread }) => startedThread(model, thread),
    FailedStartThread: ({ pageId, problem }) =>
      forThisPage(model, pageId, () =>
        whileSending(model, (anchor, text) =>
          modifyFields(model, {
            composer: () => Composer.Open({ anchor, text, send: Send.Failed({ problem }) }),
          }),
        ),
      ),
    UpdatedReply: ({ threadId, value }) => updatedReply(model, threadId, value),
    SubmittedReply: ({ threadId }) => submittedReply(model, threadId),
    SucceededReply: ({ thread }) => ({
      model: withReply(withThread(model, thread), thread.id, Option.none()),
    }),
    FailedReply: ({ threadId, problem }) => replyFailed(model, threadId, problem),
    ClickedResolve: ({ threadId }) => resolving(model, threadId),
    ClickedReopen: ({ threadId }) => reopening(model, threadId),
    SucceededChangeStatus: ({ thread }) => changedStatus(model, thread),
    FailedChangeStatus: ({ threadId, problem }) => statusChangeFailed(model, threadId, problem),
    ClickedThread: ({ threadId }) => ({ model: select(model, threadId) }),
    CompletedFocusThread: () => ({ model }),
    CompletedFocusComposer: () => ({ model }),
    ToggledResolved: ({ isOpen: isExpanded }) => ({
      model: modifyFields(model, {
        resolvedList: () => (isExpanded ? ("Expanded" as const) : ("Collapsed" as const)),
      }),
    }),
    ChangedComments: () => changed(model),
  });
