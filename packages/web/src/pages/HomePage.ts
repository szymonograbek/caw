import { GetDashboard } from "#queries/GetDashboard";
import { msg } from "@lingui/core/macro";
import { Effect, Layer, Option, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { OpenPage } from "#components/PageLayout";
import { loadStateOf } from "#domain/loadState";
import { Dashboard, dashboardTitle } from "../features/dashboard/components/Dashboard.ts";
import { i18nFor } from "../i18n/i18n.ts";
import { LocaleSchema } from "../i18n/localePrefix.ts";
import { CawApi } from "../services/CawApi.ts";

const copy = {
  home: msg`Home`,
};

export class ReloadDashboard extends Command.Service<ReloadDashboard>()(
  "dashboard/ReloadDashboard",
  { invalidates: () => [GetDashboard] },
) {
  static readonly layer = this.toLayer(() => Effect.void);
}

const HomePageMessage = UiSchema.TaggedEnum({
  ClickedSuggestion: { text: Schema.String },
  ClickedRetry: {},
});

export const HomePageEvents = UiSchema.TaggedEnum({
  ChoseSuggestion: { text: Schema.String },
});

export const HomePageNoDeps = Html.component({
  name: "HomePage",
  props: Schema.Struct({ locale: LocaleSchema, mainAgentName: Schema.String }),
  model: Schema.Struct({}),
  message: HomePageMessage,
  events: HomePageEvents,
  queries: { dashboard: { query: GetDashboard, args: () => ({}) } },
}).make({
  init: () => ({}),
  update: ($, message) =>
    HomePageMessage.match(message, {
      ClickedSuggestion: ({ text }) => $.emit(HomePageEvents.ChoseSuggestion({ text })),
      ClickedRetry: () => $.run(ReloadDashboard.make()),
    }),
  view: (h) => {
    const i18n = i18nFor(h.props.locale);
    const board = loadStateOf(h.queries.dashboard);

    return OpenPage(h, {
      title: Option.getOrElse(dashboardTitle(board), () => i18n._(copy.home)),
      actions: [],
      content: [
        Dashboard(h, {
          board,
          i18n,
          mainAgentName: h.props.mainAgentName,
          onSuggestion: (text) => HomePageMessage.ClickedSuggestion({ text }),
          onRetry: HomePageMessage.ClickedRetry(),
        }),
      ],
    });
  },
});

export const HomePage = HomePageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(GetDashboard.layer, ReloadDashboard.layer).pipe(Layer.provide(CawApi.layer)),
  ),
);
