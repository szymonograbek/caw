import { DraftKey } from "@caw/plugin-web/page";
import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { GetMainAgent } from "#queries/GetMainAgent";
import { ListAgents } from "#queries/ListAgents";
import { ListPages } from "#queries/ListPages";
import {
  AppMessage,
  ChatSheetState,
  CreatedDraft,
  DialogState,
  Suggestion,
  WorkspaceFeedState,
} from "./appModel.ts";
import { LocaleSchema } from "./i18n/localePrefix.ts";
import { AppRoute } from "./routes.ts";

/**
 * The App's props, Model, messages and queries. The update slices for navigation, for the
 * crew and for the workspace feed, each in its own file, are typed against it, and `App.ts`
 * finishes it.
 */
export const AppDef = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute, locale: LocaleSchema }),
  model: Schema.Struct({
    route: AppRoute,
    chatSheet: ChatSheetState,
    dialog: DialogState,
    workspaceFeed: WorkspaceFeedState,
    maybeSuggestion: Schema.Option(Suggestion),
    maybeCreatedDraft: Schema.Option(CreatedDraft),
    /** The key of the draft the person just started here, while its address is shown. */
    maybeStartedDraft: Schema.Option(DraftKey),
  }),
  message: AppMessage,
  queries: {
    agents: { query: ListAgents, args: () => ({}) },
    mainAgent: { query: GetMainAgent, args: () => ({}) },
    pages: { query: ListPages, args: () => ({}) },
  },
});
