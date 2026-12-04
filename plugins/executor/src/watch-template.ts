import type { EventField } from "@gloaming/caw-plugin-sdk/event-log";
import { Result, Schema } from "effect";
import { gmailInbox } from "./templates/gmail-inbox.ts";

/** A value a template's program needs, given as `--param <name>=<value>`. */
interface TemplateParam {
  readonly name: string;
  readonly summary: string;
}

/** A Watch program that ships with the Plugin, completed by its params. */
export interface WatchTemplate {
  readonly name: string;
  readonly summary: string;
  readonly params: ReadonlyArray<TemplateParam>;
  /** Executor JavaScript with `params` and `state` in scope. */
  readonly source: string;
  /** The fields of the Events it publishes, for the guide. */
  readonly fields: ReadonlyArray<EventField>;
}

export const templates: ReadonlyArray<WatchTemplate> = [gmailInbox];

const paramsLiteral = Schema.encodeSync(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
);

/**
 * The template's program with `params` bound, or why `params` do not fit it:
 * every declared param is required and no other is accepted.
 */
export const renderTemplate = (
  template: WatchTemplate,
  params: Readonly<Record<string, string>>,
): Result.Result<string, string> => {
  const declared = template.params.map((param) => param.name);
  const missing = declared.filter((name) => !Object.hasOwn(params, name));
  const unknown = Object.keys(params).filter((name) => !declared.includes(name));

  if (missing.length > 0) {
    return Result.fail(
      `${template.name} needs --param ${missing.map((name) => `${name}=...`).join(" --param ")}`,
    );
  }

  if (unknown.length > 0) {
    return Result.fail(`${template.name} takes no param ${unknown.join(", ")}`);
  }

  return Result.succeed(`const params = ${paramsLiteral(params)};\n${template.source}`);
};
