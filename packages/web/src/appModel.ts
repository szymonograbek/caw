import { DraftKey, PageId, WorkspaceEvent } from "@caw/plugin-web/page";
import { AgentSummary } from "@caw/plugin-web/web-agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Schema } from "effect";
import { Router, UiSchema } from "effect/ui";
import { AppRoute } from "./routes.ts";

export const ChatSheetState = UiSchema.TaggedEnum({
  Closed: {},
  Open: { agentId: AgentId },
});

export type ChatSheetState = typeof ChatSheetState.Type;

export const DialogState = UiSchema.TaggedEnum({
  Closed: {},
  NewAgent: {},
});

export const WorkspaceFeedState = UiSchema.TaggedEnum({
  Connecting: {},
  Live: {},
  Lost: {},
});

export const Suggestion = Schema.Struct({ agentId: AgentId, text: Schema.String });

export type Suggestion = typeof Suggestion.Type;

/**
 * A draft that became the Page `pageId` while the person stayed on it, and the key its page
 * was mounted under. The Page's route keeps that key, so the editor stays open across the
 * address change instead of remounting.
 */
export const CreatedDraft = Schema.Struct({ pageId: PageId, key: Schema.String });

export type CreatedDraft = typeof CreatedDraft.Type;

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  RequestedCloseChat: {},
  ClickedCrewMate: { agentId: AgentId },
  ClickedNewAgent: {},
  ClickedRetryAgents: {},
  ConnectedWorkspaceFeed: {},
  LostWorkspaceFeed: {},
  ReceivedWorkspaceEvent: { event: WorkspaceEvent },
  StartedDraft: { draftKey: DraftKey },
  CreatedPage: { pageId: PageId, maybeLeaving: Schema.Option(Router.Attempt) },
  RequestedCloseDialog: {},
  CreatedAgent: { agent: AgentSummary },
  ChoseSuggestion: { text: Schema.String },
});
