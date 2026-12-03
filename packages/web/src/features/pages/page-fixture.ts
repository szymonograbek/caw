import { Page, PageEntry, PageId, PageWork } from "@caw/plugin-web/page";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Option } from "effect";
import { Refresh } from "../../shared/refresh.ts";
import type { Draft, Model } from "./editor/model.ts";
import { Draft as DraftCases, PageState } from "./editor/model.ts";
import { init as initComments } from "./comments/update.ts";

/** Test data for the Pages' stories and scenes. */
export const pageId = PageId.make("homelab-pc-research");

export const shopping = {
  id: AgentId.make("agent-shopping"),
  name: "Shopping",
  handle: "shopping",
  description: Option.none(),
};

export const page = (content: string, overrides: Partial<Page> = {}): Page =>
  new Page({
    id: pageId,
    title: "Homelab PC research",
    parentId: Option.none(),
    content,
    work: PageWork.cases.Idle.make({}),
    present: [],
    ...overrides,
  });

export const entry = (
  id: string,
  title: string,
  parentId: Option.Option<string>,
  work: PageWork = PageWork.cases.Idle.make({}),
): PageEntry =>
  new PageEntry({
    id: PageId.make(id),
    title,
    parentId: Option.map(parentId, (parent) => PageId.make(parent)),
    work,
  });

/** The open Page with its text standing as `draft` says. */
export const openPage = (draft: Draft): Model => ({
  pageId,
  comments: initComments(pageId).model,
  state: PageState.Open({
    document: {
      title: "Homelab PC research",
      parentId: Option.none(),
      work: PageWork.cases.Idle.make({}),
      present: [],
      draft,
    },
  }),
});

/** The open Page showing what Caw has, with no reload in flight. */
export const syncedPage = (text: string): Model =>
  openPage(DraftCases.Synced({ text, reload: Refresh.Idle() }));
