import type { NewAgentBody } from "@caw/plugin-web/web-agent";
import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { Option, Schema, String } from "effect";

export interface NewAgentForm {
  readonly name: string;
  readonly purpose: string;
  readonly description: string;
}

const decodeDescription = Schema.decodeOption(AgentDescription);

export const newAgentOf = (form: NewAgentForm): Option.Option<NewAgentBody> => {
  const name = String.trim(form.name);
  const purpose = String.trim(form.purpose);
  const description = String.trim(form.description);
  const maybeDescription = decodeDescription(description);

  if (String.isEmpty(name)) {
    return Option.none();
  }

  if (String.isNonEmpty(description) && Option.isNone(maybeDescription)) {
    return Option.none();
  }

  return Option.some({
    name,
    purpose: String.isEmpty(purpose) ? Option.none() : Option.some(purpose),
    description: maybeDescription,
  });
};
