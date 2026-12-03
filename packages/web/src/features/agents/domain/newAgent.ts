import type { NewAgentBody } from "@caw/plugin-web/web-agent";
import { AgentDescription, agentDescriptionMaxLength } from "@gloaming/caw-plugin-sdk/agent";
import { Option, Schema, String } from "effect";
import { UiSchema } from "effect/ui";

export interface NewAgentForm {
  readonly name: string;
  readonly purpose: string;
  readonly description: string;
}

/** How close the description is to its character limit. */
export const DescriptionRoom = UiSchema.TaggedEnum({
  Plenty: {},
  Near: { left: Schema.Int },
  Over: { by: Schema.Int },
});

export type DescriptionRoom = typeof DescriptionRoom.Type;

const nearLimit = 20;

const decodeDescription = Schema.decodeOption(AgentDescription);

/** A description is one line, so a typed or pasted line break becomes a space. */
export const oneLine = (value: string) => value.replaceAll(/\r\n|\r|\n/g, " ");

export const descriptionRoom = (description: string): DescriptionRoom => {
  const left = agentDescriptionMaxLength - String.trim(description).length;

  if (left < 0) {
    return DescriptionRoom.Over({ by: -left });
  }

  if (left <= nearLimit) {
    return DescriptionRoom.Near({ left });
  }

  return DescriptionRoom.Plenty();
};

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
