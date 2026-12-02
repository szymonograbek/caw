import { fromCommand } from "@gloaming/caw-plugin-sdk/cli-command";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { CliCommandError } from "@gloaming/caw-plugin-sdk/plugin";
import { Console, Effect, Option } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { PageId, PageWork } from "./page.ts";
import { PageReview } from "./page-review.ts";
import { PageStore } from "./page-store.ts";

const failWith = (message: string) => Effect.fail(new CliCommandError({ message }));

const pageId = Argument.String("page-id").pipe(Argument.withSchema(PageId));

const describeWork = (work: PageWork) =>
  PageWork.match(work, {
    Idle: () => "",
    Reading: () => "  (the Main Agent is reading it)",
    Working: ({ agentName }) => `  (${agentName} is working on it)`,
  });

const notFound = (error: { readonly pageId: string }) =>
  failWith(`No page ${error.pageId}. Run \`caw page list\`.`);

/** `caw page list | path | assign`. */
export const pageCommand = Effect.gen(function* () {
  const store = yield* PageStore;
  const review = yield* PageReview;

  const list = Command.make("list", {}, () =>
    Effect.gen(function* () {
      const pages = yield* store.list;

      const lines = yield* Effect.forEach(pages, (page) =>
        Effect.map(review.workOf(page.id), (work) => {
          const parent = Option.match(page.parentId, {
            onNone: () => "",
            onSome: (id) => `  (under ${id})`,
          });

          return `${page.id}  ${page.title}${parent}${describeWork(work)}`;
        }),
      );

      yield* Console.log(lines.length === 0 ? "No pages." : lines.join("\n"));
    }),
  ).pipe(Command.withDescription("List Pages: id and title, parents before their subpages"));

  const path = Command.make("path", { page: pageId }, ({ page }) =>
    store.pathOf(page).pipe(Effect.flatMap(Console.log), Effect.catchTag("PageNotFound", notFound)),
  ).pipe(Command.withDescription("Print the absolute path of a Page's Markdown file"));

  const assign = Command.make(
    "assign",
    {
      page: pageId,
      agent: Flag.String("agent").pipe(
        Flag.withSchema(AgentId),
        Flag.withDescription("The Agent that does the work"),
      ),
      brief: Flag.String("brief").pipe(
        Flag.withDefault("Do what the new text on the Page asks."),
        Flag.withDescription("What to find out or produce, in a sentence or two"),
      ),
    },
    ({ page, agent, brief }) =>
      review.assign(page, agent, brief).pipe(
        Effect.andThen(Console.log(`Assigned ${page} to ${agent}. It works in the background.`)),
        Effect.catchTags({
          PageNotFound: notFound,
          AgentNotFound: () => failWith(`No agent ${agent}. Run \`caw agent list\`.`),
          PageBusy: (error) =>
            failWith(`${error.agentName} is already working on ${page}. Wait until it is done.`),
        }),
      ),
  ).pipe(
    Command.withDescription(
      "Hand a Page to an Agent, which works on it in a Background Turn; returns at once",
    ),
  );

  return fromCommand(
    Command.make("page").pipe(
      Command.withDescription("Pages: Markdown documents the person and Agents write together"),
      Command.withSubcommands([list, path, assign]),
    ),
    "List Pages, find their files and assign them to Agents",
  );
});
