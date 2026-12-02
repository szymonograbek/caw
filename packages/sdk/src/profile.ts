import { Schema } from "effect";
import { HarnessName, ProfileName } from "./ids.ts";

/**
 * The named Harness settings an Agent uses. A Session stays bound to the
 * profile it started with; changing an Agent's profile makes the next message
 * in each of its Conversations start a new Session.
 */
export class Profile extends Schema.Class<Profile, { readonly brand: unique symbol }>("Profile")({
  name: ProfileName,
  harness: HarnessName,
  env: Schema.Record(Schema.String, Schema.String),
  model: Schema.Option(Schema.String),
  /** The reasoning effort, e.g. `low` or `high`; `None` means the Harness default. */
  effort: Schema.Option(Schema.String),
  /** Overrides the Workspace directory as the Sessions' cwd. */
  cwd: Schema.Option(Schema.String),
  /** Claude `settingSources`; `None` means the Harness default (`user`, `project`, `local`). */
  settingSources: Schema.Option(Schema.Array(Schema.String)),
}) {}

export const defaultProfileName = ProfileName.make("default");
