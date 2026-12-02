import { fromCommand } from "@gloaming/caw-plugin-sdk/cli-command";
import { CliCommandError } from "@gloaming/caw-plugin-sdk/plugin";
import { Console, Effect } from "effect";
import { Command } from "effect/cli";
import { DashboardFile } from "./dashboard-file.ts";
import { DashboardView } from "./dashboard-node.ts";

const problemList = (problems: ReadonlyArray<string>) =>
  problems.map((problem) => `- ${problem}`).join("\n");

/** `caw dashboard path | check`. */
export const dashboardCommand = Effect.gen(function* () {
  const dashboard = yield* DashboardFile;

  const path = Command.make("path", {}, () => Console.log(dashboard.path)).pipe(
    Command.withDescription("Print the absolute path of the Dashboard's OpenUI Lang file"),
  );

  const check = Command.make("check", {}, () =>
    Effect.flatMap(dashboard.view, (view) =>
      DashboardView.match(view, {
        Empty: () => Console.log(`Empty: nothing is written at ${dashboard.path} yet.`),
        Ready: ({ problems }) =>
          problems.length === 0
            ? Console.log("ok")
            : Effect.fail(
                new CliCommandError({
                  message: `The Dashboard shows, but these parts were dropped:\n${problemList(problems)}`,
                }),
              ),
        Invalid: ({ problems }) =>
          Effect.fail(
            new CliCommandError({
              message: `The Dashboard does not show:\n${problemList(problems)}`,
            }),
          ),
      }),
    ),
  ).pipe(Command.withDescription("Parse the Dashboard file and print its problems, or ok"));

  return fromCommand(
    Command.make("dashboard").pipe(
      Command.withDescription("The Dashboard the Main Agent writes in OpenUI Lang"),
      Command.withSubcommands([path, check]),
    ),
    "Find and check the Dashboard file",
  );
});
