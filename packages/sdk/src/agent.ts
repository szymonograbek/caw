import { Schema } from "effect";
import { AgentId, ProfileName } from "./ids.ts";

/** The most characters an `AgentDescription` may have. */
export const agentDescriptionMaxLength = 200;

/**
 * One line saying what an Agent does, such as "Researches homelab hardware
 * and writes comparisons". It is public: the Main Agent routes Page work by it
 * and the web app shows it. It is not a prompt: the purpose stays the
 * Workspace's `CLAUDE.md`.
 */
export const AgentDescription = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isNonEmpty(),
  Schema.isMaxLength(agentDescriptionMaxLength),
  Schema.isPattern(/^[^\r\n]*$/, { expected: "a single line" }),
).pipe(Schema.brand("AgentDescription"));

export type AgentDescription = typeof AgentDescription.Type;

/**
 * A named, long-lived entity with a purpose. It owns a Workspace (whose
 * `CLAUDE.md` is the purpose), a Harness profile and its Memories; any number
 * of Conversations can be bound to it.
 */
export class Agent extends Schema.Class<Agent, { readonly brand: unique symbol }>("Agent")({
  id: AgentId,
  name: Schema.NonEmptyString,
  description: Schema.Option(AgentDescription),
  /** `None` means the `default` profile. */
  profile: Schema.Option(ProfileName),
}) {}
