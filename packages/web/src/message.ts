import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";
import { UrlRequest } from "foldkit/navigation";
import { Url } from "foldkit/url";
import { AgentSummary } from "./features/agents/domain/agent.ts";
import * as Chat from "./features/chat/message.ts";
import * as NewAgent from "./features/new-agent/message.ts";
import { ApiProblem } from "./runtime/api-problem.ts";

export const Message = defineMessageUnion({
  ClickedLink: { request: UrlRequest },
  ChangedUrl: { url: Url },
  CompletedNavigate: {},
  CompletedLoadExternal: {},
  SucceededLoadAgents: { agents: Schema.Array(AgentSummary) },
  FailedLoadAgents: { problem: ApiProblem },
  ClickedRetryAgents: {},
  ClickedNewAgent: {},
  ClickedMenu: {},
  ClickedDismissSidebar: {},
  GotChatMessage: { message: Chat.Message },
  GotNewAgentMessage: { message: NewAgent.Message },
});

export type Message = typeof Message.Type;
