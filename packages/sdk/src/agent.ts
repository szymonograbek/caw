import { Schema } from "effect";
import { AgentId, ProfileName } from "./ids.ts";

/**
 * A named, long-lived entity with a purpose. It owns a Workspace (whose
 * `CLAUDE.md` is the purpose), a Harness profile and its Memories; any number
 * of Conversations can be bound to it.
 */
export class Agent extends Schema.Class<Agent, { readonly brand: unique symbol }>("Agent")({
  id: AgentId,
  name: Schema.NonEmptyString,
  /** `None` means the `default` profile. */
  profile: Schema.Option(ProfileName),
}) {}
