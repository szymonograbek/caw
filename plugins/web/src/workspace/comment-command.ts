import { CurrentCliContext } from "@gloaming/caw-plugin-sdk/cli-command";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Caw, CliCommandError } from "@gloaming/caw-plugin-sdk/plugin";
import { Console, Effect, Schema } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { CommentReplies } from "./comment-replies.ts";
import { PageId } from "./page.ts";
import type { CommentAnchor } from "./page-comment.ts";
import { CommentAuthor, ThreadId, ThreadStatus, ThreadWork } from "./page-comment.ts";
import type { StoredThread } from "./page-comments.ts";
import { PageComments } from "./page-comments.ts";
import { PageStore } from "./page-store.ts";

const failWith = (message: string) => Effect.fail(new CliCommandError({ message }));

const pageNotFound = (error: { readonly pageId: string }) =>
  failWith(`No page ${error.pageId}. Run \`caw page list\`.`);

const threadNotFound = (error: { readonly threadId: string }) =>
  failWith(`No comment thread ${error.threadId}. Run \`caw page comment list <page-id>\`.`);

/** How much text around a quote the anchor keeps, as the web app does. */
const contextLength = 32;

/**
 * The anchor of `quote` on a Page: its first place in the Page's file, with
 * the text around it. A quote the file does not hold, such as text the web
 * app renders differently from its Markdown, has no text around it.
 */
const anchorIn = (content: string, quote: string): CommentAnchor => {
  const at = content.indexOf(quote);

  if (at === -1) {
    return { quote, prefix: "", suffix: "" };
  }

  const end = at + quote.length;

  return {
    quote,
    prefix: content.slice(Math.max(0, at - contextLength), at),
    suffix: content.slice(end, end + contextLength),
  };
};

const authorName = (author: CommentAuthor) =>
  CommentAuthor.match(author, { Person: () => "the person", Agent: ({ agentName }) => agentName });

const threadLines = (thread: StoredThread, work: ThreadWork) => [
  [
    thread.id,
    ThreadStatus.match(thread.status, { Open: () => "open", Resolved: () => "resolved" }),
    `on "${thread.anchor.quote}"`,
    ThreadWork.match(work, {
      Idle: () => "",
      Replying: ({ agentName }) => `(${agentName} is replying)`,
    }),
  ]
    .filter((part) => part !== "")
    .join("  "),
  ...thread.comments.map((comment) => `  ${authorName(comment.author)}: ${comment.text}`),
];

/** `caw page comment list | add | assign`. */
export const commentCommand = Effect.gen(function* () {
  const caw = yield* Caw;
  const comments = yield* PageComments;
  const replies = yield* CommentReplies;
  const store = yield* PageStore;

  const pageId = Argument.String("page-id").pipe(Argument.withSchema(PageId));

  const list = Command.make("list", { page: pageId }, ({ page }) =>
    Effect.gen(function* () {
      const threads = yield* comments.threads(page);

      const lines = yield* Effect.forEach(threads, (thread) =>
        Effect.map(replies.workOf(thread.id), (work) => threadLines(thread, work).join("\n")),
      );

      yield* Console.log(lines.length === 0 ? "No comments." : lines.join("\n\n"));
    }).pipe(Effect.catchTag("PageNotFound", pageNotFound)),
  ).pipe(
    Command.withDescription(
      "List a Page's comment threads, oldest first: id, status, the quoted passage and every comment",
    ),
  );

  const add = Command.make(
    "add",
    {
      page: pageId,
      quote: Flag.String("quote").pipe(
        Flag.withSchema(Schema.NonEmptyString),
        Flag.withDescription("The passage the thread is about, exactly as the Page has it"),
      ),
      text: Argument.String("text").pipe(Argument.withSchema(Schema.NonEmptyString)),
    },
    ({ page, quote, text }) =>
      Effect.gen(function* () {
        const { agentId } = yield* CurrentCliContext;

        const author = yield* Effect.fromOption(agentId).pipe(
          Effect.mapError(
            () =>
              new CliCommandError({
                message:
                  "Run this inside an Agent's Session: the comment is posted as the Agent in CAW_AGENT_ID, and there is none here.",
              }),
          ),
        );

        const agent = yield* caw.agent(author);
        const { content } = yield* store.read(page);

        const thread = yield* comments.open(page, {
          anchor: anchorIn(content, quote),
          text,
          author: CommentAuthor.cases.Agent.make({ agentId: agent.id, agentName: agent.name }),
        });

        yield* Console.log(`Added thread ${thread.id} on ${page}.`);
      }).pipe(
        Effect.catchTags({
          PageNotFound: pageNotFound,
          AgentNotFound: (error) => failWith(`No agent ${error.agentId}.`),
        }),
      ),
  ).pipe(
    Command.withDescription(
      "Start a comment thread on a passage of a Page, as your Agent, to ask the person about it",
    ),
  );

  const assign = Command.make(
    "assign",
    {
      thread: Argument.String("thread-id").pipe(Argument.withSchema(ThreadId)),
      agent: Flag.String("agent").pipe(
        Flag.withSchema(AgentId),
        Flag.withDescription("The Agent that answers the thread"),
      ),
    },
    ({ thread, agent }) =>
      replies.assign(thread, agent).pipe(
        Effect.flatMap((assigned) =>
          Console.log(`Handed ${thread} to ${assigned.name}. It answers in the background.`),
        ),
        Effect.catchTags({
          ThreadNotFound: threadNotFound,
          AgentNotFound: () => failWith(`No agent ${agent}. Run \`caw agent list\`.`),
        }),
      ),
  ).pipe(
    Command.withDescription(
      "Hand a comment thread to another Agent, which answers it in a Background Turn",
    ),
  );

  return Command.make("comment").pipe(
    Command.withDescription("Comment threads on passages of Pages"),
    Command.withSubcommands([list, add, assign]),
  );
});
