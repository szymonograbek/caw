import { DashboardView } from "@caw/plugin-web/dashboard-node";
import { Command, expectOutMessage, given, message, model, story } from "foldkit/story";
import { describe, expect, test } from "vitest";
import { Refresh } from "../../shared/refresh.ts";
import { LoadDashboard } from "./command.ts";
import { Message, OutMessage } from "./message.ts";
import { Board } from "./model.ts";
import { changed, init, update } from "./update.ts";

const ready = (title: string) =>
  DashboardView.cases.Ready.make({ dashboard: { title, children: [] }, problems: [] });

describe("the Dashboard", () => {
  test("a change the Main Agent makes during a load is read once that load answers", () => {
    story(
      update,
      given(changed(init().model).model),
      model((dashboard) => expect(dashboard.refresh).toEqual(Refresh.RunningStale())),
      message(Message.SucceededLoadDashboard({ view: ready("Old") })),
      Command.expectExact(LoadDashboard()),
      Command.resolve(LoadDashboard, Message.SucceededLoadDashboard({ view: ready("New") })),
      model((dashboard) => {
        expect(dashboard.board).toEqual(Board.Loaded({ view: ready("New") }));
        expect(dashboard.refresh).toEqual(Refresh.Idle());
      }),
    );
  });

  test("a reload that fails keeps the Dashboard on screen", () => {
    const loaded = { board: Board.Loaded({ view: ready("Mine") }), refresh: Refresh.Idle() };

    story(
      update,
      given(changed(loaded).model),
      message(Message.FailedLoadDashboard({ problem: "Unavailable" })),
      model((dashboard) => expect(dashboard.board).toEqual(Board.Loaded({ view: ready("Mine") }))),
    );
  });

  test("a first load that fails shows why, and can be tried again", () => {
    story(
      update,
      given(init().model),
      message(Message.FailedLoadDashboard({ problem: "Unavailable" })),
      model((dashboard) =>
        expect(dashboard.board).toEqual(Board.Failed({ problem: "Unavailable" })),
      ),
      message(Message.ClickedRetry()),
      Command.expectExact(LoadDashboard()),
      Command.resolve(LoadDashboard, Message.SucceededLoadDashboard({ view: ready("Mine") })),
    );
  });

  test("a picked suggestion goes to the parent, which owns the Main Agent's chat", () => {
    story(
      update,
      given(init().model),
      message(Message.ClickedSuggestion({ text: "Build my dashboard" })),
      expectOutMessage(OutMessage.ChoseSuggestion({ text: "Build my dashboard" })),
    );
  });
});
