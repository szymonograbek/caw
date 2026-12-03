import type { Update } from "foldkit";
import { modifyFields } from "foldkit/struct";
import type { CawApi } from "../../runtime/caw-api.ts";
import type { RefreshStep } from "../../shared/refresh.ts";
import { Refresh, requestRefresh, settleRefresh } from "../../shared/refresh.ts";
import { LoadDashboard } from "./command.ts";
import { Message, OutMessage } from "./message.ts";
import type { Model } from "./model.ts";
import { Board } from "./model.ts";

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, CawApi>;

type Return = Update.Return<Model, Message, CawApi>;

export const init = (): Return => ({
  model: { board: Board.Loading(), refresh: Refresh.Running() },
  commands: [LoadDashboard()],
});

const applyRefresh = (model: Model, step: RefreshStep): Return => {
  const next = modifyFields(model, { refresh: () => step.refresh });

  if (!step.shouldLoad) {
    return { model: next };
  }

  return { model: next, commands: [LoadDashboard()] };
};

/** The Main Agent changed the Dashboard: load it again, keeping the current one on screen meanwhile. */
export const changed = (model: Model): Return => applyRefresh(model, requestRefresh(model.refresh));

/** A reload that fails keeps the Dashboard already on screen; only a first load shows the failure. */
const failedBoard = (board: Board, failure: Board): Board =>
  Board.match(board, {
    Loading: () => failure,
    Failed: () => failure,
    Loaded: () => board,
  });

export const update = (model: Model, message: Message): UpdateReturn =>
  Message.match<UpdateReturn>(message, {
    SucceededLoadDashboard: ({ view }) =>
      applyRefresh(
        modifyFields(model, { board: () => Board.Loaded({ view }) }),
        settleRefresh(model.refresh),
      ),
    FailedLoadDashboard: ({ problem }) =>
      applyRefresh(
        modifyFields(model, { board: (board) => failedBoard(board, Board.Failed({ problem })) }),
        settleRefresh(model.refresh),
      ),
    ClickedRetry: () =>
      applyRefresh(
        modifyFields(model, { board: () => Board.Loading() }),
        requestRefresh(model.refresh),
      ),
    ClickedSuggestion: ({ text }) => ({ model, outMessage: OutMessage.ChoseSuggestion({ text }) }),
  });
