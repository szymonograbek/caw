import { WorkspaceEvent } from "@caw/plugin-web/page";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";
import { UrlRequest } from "foldkit/navigation";
import { Url } from "foldkit/url";
import { AgentSummary } from "./features/agents/domain/agent.ts";
import * as Chat from "./features/chat/message.ts";
import * as Dashboard from "./features/dashboard/message.ts";
import * as NewAgent from "./features/new-agent/message.ts";
import * as Editor from "./features/pages/editor/message.ts";
import * as PageListFeature from "./features/pages/list/message.ts";
import * as NewPage from "./features/pages/new-page/message.ts";
import { ApiProblem } from "./runtime/api-problem.ts";

export const Message = defineMessageUnion({
  ClickedLink: { request: UrlRequest },
  ChangedUrl: { url: Url },
  CompletedNavigate: {},
  CompletedLoadExternal: {},
  SucceededLoadAgents: { agents: Schema.Array(AgentSummary) },
  FailedLoadAgents: { problem: ApiProblem },
  SucceededLoadMainAgent: { agent: AgentSummary },
  FailedLoadMainAgent: { problem: ApiProblem },
  ClickedRetryAgents: {},
  ClickedNewAgent: {},
  ClickedMenu: {},
  ClickedDismissSidebar: {},
  ClickedCollapseSidebar: {},
  ClickedExpandSidebar: {},
  ConnectedWorkspaceFeed: {},
  LostWorkspaceFeed: {},
  ReceivedWorkspaceEvent: { event: WorkspaceEvent },
  GotChatMessage: { message: Chat.Message },
  GotNewAgentMessage: { message: NewAgent.Message },
  GotDashboardMessage: { message: Dashboard.Message },
  GotPageListMessage: { message: PageListFeature.Message },
  GotEditorMessage: { message: Editor.Message },
  GotNewPageMessage: { message: NewPage.Message },
});

export type Message = typeof Message.Type;
