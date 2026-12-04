import { HarnessError } from "@gloaming/caw-plugin-sdk/harness";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { AgentNotFound } from "@gloaming/caw-plugin-sdk/plugin";
import type { JsonSchema } from "effect";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { DaemonEnvironment } from "../home/daemon-environment.ts";
import { Registry } from "../plugins/registry.ts";
import { SessionRouting } from "../routing/session-routing.ts";
import { Agents } from "../store/agents.ts";

/** What `Answers.answer` asks: a prompt for an Agent and the shape of its answer. */
export interface Question<A, I> {
  readonly agentId: AgentId;
  readonly prompt: string;
  readonly schema: Schema.Codec<A, I>;
}

/**
 * The JSON Schema of `schema`'s JSON form, with its definitions inlined
 * under `$defs` so it stands alone, as a model's structured output needs.
 */
const jsonSchemaOf = <A, I>(schema: Schema.Codec<A, I>): JsonSchema.JsonSchema => {
  const document = Schema.toJsonSchemaDocument(schema);

  return Object.keys(document.definitions).length === 0
    ? document.schema
    : { ...document.schema, $defs: document.definitions };
};

/** Asks an Agent's Harness one question and decodes its JSON answer (`Harness.answer`). */
export class Answers extends Context.Service<
  Answers,
  {
    readonly answer: <A, I>(
      question: Question<A, I>,
    ) => Effect.Effect<A, HarnessError | AgentNotFound>;
  }
>()("@caw/core/Answers") {
  static readonly layer = Layer.effect(
    Answers,
    Effect.gen(function* () {
      const agents = yield* Agents;
      const routing = yield* SessionRouting;
      const registry = yield* Registry;
      const environment = yield* DaemonEnvironment;

      /** The Harness, profile and env the Agent's Sessions would start on. */
      const harnessFor = Effect.fn("Answers.harnessFor")(function* (agentId: AgentId) {
        const agent = yield* agents.get(agentId).pipe(
          Effect.flatMap(Effect.fromOption),
          Effect.mapError(() => new AgentNotFound({ agentId })),
        );

        const profile = yield* routing
          .profileOf(agent)
          .pipe(
            Effect.catchTag("NoHarnessRegistered", (cause) =>
              Effect.fail(
                new HarnessError({ harness: "none", message: "No Harness is registered.", cause }),
              ),
            ),
          );

        const harness = yield* registry.harness(Option.some(profile.harness));

        if (Option.isNone(harness)) {
          return yield* new HarnessError({
            harness: profile.harness,
            message: `No Harness named ${profile.harness} is registered.`,
            cause: undefined,
          });
        }

        return { harness: harness.value, profile, env: { ...environment.vars, ...profile.env } };
      });

      const answer = <A, I>(question: Question<A, I>) =>
        Effect.gen(function* () {
          const { harness, profile, env } = yield* harnessFor(question.agentId);

          const json = yield* harness.answer({
            profile,
            env,
            prompt: question.prompt,
            schema: jsonSchemaOf(question.schema),
          });

          return yield* Schema.decodeEffect(Schema.toCodecJson(question.schema))(json).pipe(
            Effect.mapError(
              (issue) =>
                new HarnessError({
                  harness: harness.name,
                  message: `The answer does not match the schema: ${issue.message}`,
                  cause: issue,
                }),
            ),
          );
        }).pipe(
          Effect.withSpan("Answers.answer"),
          Effect.annotateLogs({ agentId: question.agentId }),
        );

      return { answer };
    }),
  );
}
