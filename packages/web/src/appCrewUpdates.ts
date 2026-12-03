import { Option } from "effect";
import { Command, Router } from "effect/ui";
import { loadedValue, loadStateOf } from "#domain/loadState";
import { ReloadAgents } from "./appCommands.ts";
import { takesSheet, toggledSheet } from "./appChatSheet.ts";
import { AppDef } from "./appDef.ts";
import { ChatSheetState, DialogState } from "./appModel.ts";
import { AppRoute } from "./routes.ts";

const AppNavigation = Router.navigable(AppRoute);

/** How the App handles the crew: its chat sheet, the New agent dialog and the Home suggestions. */
export const crewUpdates = {
  RequestedCloseChat: AppDef.update("RequestedCloseChat", ($) =>
    $.evolve({ chatSheet: () => ChatSheetState.Closed() }),
  ),
  ClickedCrewMate: AppDef.update("ClickedCrewMate", ($, { agentId }) =>
    takesSheet($.model.route)
      ? $.evolve({ chatSheet: (chatSheet) => toggledSheet(chatSheet, agentId) })
      : $.run(AppNavigation.Agent.push({ params: { agentId } }).pipe(Command.asNoop)),
  ),
  ClickedNewAgent: AppDef.update("ClickedNewAgent", ($) =>
    $.evolve({ dialog: DialogState.NewAgent() }),
  ),
  ClickedRetryAgents: AppDef.update("ClickedRetryAgents", ($) => $.run(ReloadAgents.make())),
  RequestedCloseDialog: AppDef.update("RequestedCloseDialog", ($) =>
    $.evolve({ dialog: DialogState.Closed() }),
  ),
  CreatedAgent: AppDef.update("CreatedAgent", ($, { agent }) =>
    $.evolve({ dialog: DialogState.Closed() }).run(
      AppNavigation.Agent.push({ params: { agentId: agent.id } }).pipe(Command.asNoop),
    ),
  ),
  ChoseSuggestion: AppDef.update("ChoseSuggestion", ($, { text }) =>
    Option.match(loadedValue(loadStateOf($.queries.mainAgent)), {
      onNone: () => $.model,
      onSome: (agent) =>
        $.evolve({
          maybeSuggestion: () => Option.some({ agentId: agent.id, text }),
        }).run(AppNavigation.Agent.push({ params: { agentId: agent.id } }).pipe(Command.asNoop)),
    }),
  ),
};
