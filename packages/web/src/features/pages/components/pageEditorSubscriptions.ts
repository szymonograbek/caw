import { Duration, Effect, Option, Stream } from "effect";
import { Router, Subscription } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";
import { CommentPanel } from "../domain/commentPanel.ts";
import { mustCreateBeforeLeaving } from "../domain/draftCreation.ts";
import { EditorPage } from "../domain/editorPage.ts";
import { waitingText } from "../domain/pageDraft.ts";
import { PageEditorMessage } from "./pageEditorMessage.ts";

const saveDelay = Duration.seconds(1);

/** How long the pointer rests on a highlight before its thread peeks. */
const hoverDelay = Duration.millis(200);

/**
 * How long a peek stays after the pointer leaves, so it can travel to the panel. A diagonal
 * path from a highlight to the top of the rail took about 300 ms in the browser, so 300 ms
 * closed the peek under the pointer.
 */
const peekGrace = Duration.millis(500);

const after = <A>(delay: Duration.Duration, message: A) =>
  Stream.fromEffect(Effect.sleep(delay).pipe(Effect.as(message)));

/**
 * The save after a pause in typing on a Page, and the block that holds a navigation away
 * from a draft until the draft is created: `RequestedLeave` creates it, then goes.
 */
export const pageSubscriptions = (page: EditorPage) =>
  EditorPage.match(page, {
    Finding: () => [],
    New: () =>
      mustCreateBeforeLeaving(page)
        ? [Router.blocked("new-page", (attempt) => PageEditorMessage.RequestedLeave({ attempt }))]
        : [],
    Saved: ({ draft }) =>
      Option.match(waitingText(draft), {
        onNone: () => [],
        onSome: (text) => [
          Subscription.make("autosave", text, () =>
            after(saveDelay, PageEditorMessage.ElapsedSaveDelay()),
          ),
        ],
      }),
  });

/** The waits a peek runs on, and Escape while the panel is pinned open. */
export const panelSubscriptions = (panel: CommentPanel) =>
  CommentPanel.match(panel, {
    Closed: () => [],
    Hovering: ({ threadId }) => [
      Subscription.make("hoverDelay", threadId, () =>
        after(hoverDelay, PageEditorMessage.ElapsedHoverDelay()),
      ),
    ],
    Peeking: ({ threadId, pointer }) =>
      pointer === "Away"
        ? [
            Subscription.make("peekGrace", threadId, () =>
              after(peekGrace, PageEditorMessage.ElapsedPeekGrace()),
            ),
          ]
        : [],
    Pinned: () => [
      HtmlSubscription.keySequences([
        { key: "Escape", message: PageEditorMessage.PressedEscape(), whileTyping: true },
      ]),
    ],
  });
