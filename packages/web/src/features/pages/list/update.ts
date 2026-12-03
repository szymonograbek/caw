import type { PageId, PageWork } from "@caw/plugin-web/page";
import { PageEntry } from "@caw/plugin-web/page";
import type { Update } from "foldkit";
import { modifyFields } from "foldkit/struct";
import type { CawApi } from "../../../runtime/caw-api.ts";
import type { RefreshStep } from "../../../shared/refresh.ts";
import { Refresh, requestRefresh, settleRefresh } from "../../../shared/refresh.ts";
import { LoadPages } from "./command.ts";
import { Message, OutMessage } from "./message.ts";
import type { Model } from "./model.ts";
import { PageList } from "./model.ts";

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, CawApi>;

type Return = Update.Return<Model, Message, CawApi>;

export const init = (): Return => ({
  model: { list: PageList.Loading(), refresh: Refresh.Running() },
  commands: [LoadPages()],
});

const applyRefresh = (model: Model, step: RefreshStep): Return => {
  const next = modifyFields(model, { refresh: () => step.refresh });

  if (!step.shouldLoad) {
    return { model: next };
  }

  return { model: next, commands: [LoadPages()] };
};

/** A Page was added, removed, renamed or moved: list them again, keeping the current list meanwhile. */
export const changed = (model: Model): Return => applyRefresh(model, requestRefresh(model.refresh));

const mapEntries = (model: Model, change: (entry: PageEntry) => PageEntry): Model =>
  modifyFields(model, {
    list: (list) =>
      PageList.match(list, {
        Loading: () => list,
        Failed: () => list,
        Loaded: ({ entries }) => PageList.Loaded({ entries: entries.map(change) }),
      }),
  });

/** Who is busy with a Page changed; the rest of the list stays. */
export const changedWork = (model: Model, pageId: PageId, work: PageWork): Model =>
  mapEntries(model, (entry) =>
    entry.id === pageId
      ? new PageEntry({ id: entry.id, title: entry.title, parentId: entry.parentId, work })
      : entry,
  );

/** The person created a Page: it shows at once, before the list is read again. */
export const added = (model: Model, entry: PageEntry): Model =>
  modifyFields(model, {
    list: (list) =>
      PageList.match(list, {
        Loading: () => list,
        Failed: () => list,
        Loaded: ({ entries }) =>
          PageList.Loaded({
            entries: entries.some((known) => known.id === entry.id) ? entries : [...entries, entry],
          }),
      }),
  });

/** A reload that fails keeps the list already on screen; only a first load shows the failure. */
const failedList = (list: PageList, failure: PageList): PageList =>
  PageList.match(list, {
    Loading: () => failure,
    Failed: () => failure,
    Loaded: () => list,
  });

export const update = (model: Model, message: Message): UpdateReturn =>
  Message.match<UpdateReturn>(message, {
    SucceededLoadPages: ({ entries }) =>
      applyRefresh(
        modifyFields(model, { list: () => PageList.Loaded({ entries }) }),
        settleRefresh(model.refresh),
      ),
    FailedLoadPages: ({ problem }) =>
      applyRefresh(
        modifyFields(model, { list: (list) => failedList(list, PageList.Failed({ problem })) }),
        settleRefresh(model.refresh),
      ),
    ClickedRetry: () =>
      applyRefresh(
        modifyFields(model, { list: () => PageList.Loading() }),
        requestRefresh(model.refresh),
      ),
    ClickedNewPage: () => ({ model, outMessage: OutMessage.RequestedNewPage() }),
    ClickedMenu: () => ({ model, outMessage: OutMessage.RequestedNavigation() }),
  });
