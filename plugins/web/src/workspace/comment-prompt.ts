import type { ConversationId } from "@gloaming/caw-plugin-sdk/ids";
import { Option } from "effect";
import type { PageId } from "./page.ts";
import type { ThreadId } from "./page-comment.ts";
import { CommentAuthor } from "./page-comment.ts";
import type { StoredThread } from "./page-comments.ts";
import type { Candidate } from "./page-prompts.ts";
import { candidateLine, newPageLines } from "./page-prompts.ts";

/*
 * The Background Turn prompt of an Agent answering a comment thread. The
 * Agent's final reply is posted as its comment, so the prompt asks for the
 * answer alone. The rules for the person's text are the ones Page work
 * follows (`page-prompts.ts`, the `pages` Guide page): change them together.
 */

/** The Page the thread is on. */
export interface CommentedPage {
  readonly id: PageId;
  readonly title: string;
  /** The Page's file, as an absolute path. */
  readonly path: string;
}

const authorName = (author: CommentAuthor) =>
  CommentAuthor.match(author, {
    Person: () => "The person",
    Agent: ({ agentName }) => agentName,
  });

/** What only the Main Agent may do: hand the thread to an Agent that fits it better. */
const handOverLines = (thread: ThreadId, candidates: ReadonlyArray<Candidate>) => [
  "",
  "Agents you can hand the thread to (id, name, handle, description):",
  ...(candidates.length === 0 ? ["(none yet)"] : candidates.map(candidateLine)),
  "",
  `When one of them fits the comment better than you, because it asks for that Agent's kind of work, hand the thread over: \`caw page comment assign ${thread} --agent <agent id>\`. Then stop: that Agent answers, and your reply is not posted.`,
];

export const commentPrompt = ({
  page,
  thread,
  chat,
  candidates,
}: {
  readonly page: CommentedPage;
  readonly thread: StoredThread;
  /** The answering Agent's web chat, where a Schedule's runs arrive. */
  readonly chat: ConversationId;
  /** The Agents the Main Agent may hand the thread to; None for any other Agent. */
  readonly candidates: Option.Option<ReadonlyArray<Candidate>>;
}): string =>
  [
    "The person commented on a passage of one of their Pages, and the comment is yours to answer. Your final reply is posted as your comment in the thread.",
    "",
    `Page: ${page.title} (id ${page.id})`,
    `File: ${page.path}`,
    `Thread: ${thread.id}`,
    "",
    "The passage, with the text around it:",
    "<passage>",
    `…${thread.anchor.prefix}«${thread.anchor.quote}»${thread.anchor.suffix}…`,
    "</passage>",
    "",
    "The thread so far, oldest first:",
    "<thread>",
    ...thread.comments.map((comment) => `${authorName(comment.author)}: ${comment.text}`),
    "</thread>",
    "",
    "1. Answer the latest comment from the person. Read the Page file when the passage needs its context, and check sources when the comment asks a question you cannot answer from what you know.",
    "2. When the comment asks for a change to the Page, make it in the Page file:",
    "- The person's text is theirs. Change it only where the comment asks you to, and never delete, reword or move the rest.",
    "- Read the file right before each edit, and change it with your Edit tool. The person may be typing in it: when an edit fails because the file changed, read it again and redo the edit.",
    ...newPageLines(page.id, chat),
    ...Option.match(candidates, {
      onNone: () => [],
      onSome: (agents) => handOverLines(thread.id, agents),
    }),
    "",
    "Reply with the answer only, in a few sentences of Markdown, as a comment in the thread: what you found, or what you changed on the Page.",
  ].join("\n");
