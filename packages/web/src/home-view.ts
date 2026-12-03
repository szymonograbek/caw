import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { dashboardTitle } from "./features/dashboard/model.ts";
import * as DashboardView from "./features/dashboard/view.ts";
import { routeLocale } from "./route.ts";
import { openPage } from "./ui/page-layout.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";

const copy = {
  home: msg`Home`,
};

/**
 * Home: only what the Main Agent chose to put on the Dashboard, under the
 * title it gave it. Talking to anyone is one press away in the crew bar.
 */
export const homeView = (
  model: Model,
  context: Readonly<{ i18n: I18n; mainAgentName: string }>,
  h: HtmlBuilder<Message>,
): Html =>
  openPage(
    {
      title: Option.getOrElse(dashboardTitle(model.dashboard), () => context.i18n._(copy.home)),
      content: [
        h.submodel({
          slotId: "dashboard",
          model: model.dashboard,
          view: DashboardView.view,
          viewInputs: { locale: routeLocale(model.route), mainAgentName: context.mainAgentName },
          toParentMessage: (message) => Message.GotDashboardMessage({ message }),
        }),
      ],
    },
    h,
  );
