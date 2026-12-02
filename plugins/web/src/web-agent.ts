import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { Agent } from "@gloaming/caw-plugin-sdk/agent";
import { Schema } from "effect";
import { handleOf } from "./workspace/page-mentions.ts";

/** How the API names an Agent: `GET /agents`, `GET /main` and `POST /agents` answer with it. */
export const AgentSummary = Schema.Struct({
  id: AgentId,
  name: Schema.String,
  /** How the person mentions the Agent on a Page, without the `@`: "Homelab Researcher" is `homelab-researcher`. */
  handle: Schema.String,
  /** `null` on the wire when the Agent has none. */
  description: Schema.OptionFromNullOr(AgentDescription),
});

export type AgentSummary = typeof AgentSummary.Type;

/** The API's view of an Agent; the handle comes from the rule Page review reads mentions with. */
export const agentSummary = (agent: Agent): AgentSummary => ({
  id: agent.id,
  name: agent.name,
  handle: handleOf(agent.name),
  description: agent.description,
});

/** What `POST /agents` takes. The purpose becomes the Workspace's CLAUDE.md. */
export const NewAgentBody = Schema.Struct({
  name: Schema.NonEmptyString,
  purpose: Schema.OptionFromOptionalKey(Schema.NonEmptyString),
  description: Schema.OptionFromOptionalKey(AgentDescription),
});

export type NewAgentBody = typeof NewAgentBody.Type;
