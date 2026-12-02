import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Schema } from "effect";

/** One Agent as `GET /agents` lists it. */
export const AgentSummary = Schema.Struct({ id: AgentId, name: Schema.String });

export type AgentSummary = typeof AgentSummary.Type;

/** What `POST /agents` takes: a name, and a purpose that becomes the Workspace's CLAUDE.md. */
export const NewAgent = Schema.Struct({
  name: Schema.NonEmptyString,
  purpose: Schema.OptionFromOptionalKey(Schema.NonEmptyString),
});

export type NewAgent = typeof NewAgent.Type;
