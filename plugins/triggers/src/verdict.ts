import { Data, Option, Schema } from "effect";
import type { Filter } from "./filter.ts";

/** Whether an Event matches a Trigger, and why. */
export type Verdict = Data.TaggedEnum<{
  /** The Event is of another type than the Trigger's. */
  OtherType: {};
  FilterMissed: { readonly filter: Filter };
  ConditionUnmet: { readonly reason: string };
  /** `reason` is the condition's, when the Trigger has one. */
  Matched: { readonly reason: Option.Option<string> };
}>;

export const Verdict = Data.taggedEnum<Verdict>();

/** What the matching fiber does with an Event for one Trigger. */
export type Reaction = Data.TaggedEnum<{
  /** Not its type, too old, already handled or a filter missed: nothing is written. */
  Ignore: {};
  Skip: { readonly reason: string };
  Fire: { readonly reason: Option.Option<string> };
}>;

export const Reaction = Data.taggedEnum<Reaction>();

/** What a condition check can decide. */
export type ConditionVerdict = Extract<Verdict, { readonly _tag: "Matched" | "ConditionUnmet" }>;

export class TriggerNotFound extends Schema.TaggedError<
  TriggerNotFound,
  { readonly brand: unique symbol }
>()("TriggerNotFound", {
  triggerId: Schema.String,
}) {}

export class EventNotFound extends Schema.TaggedError<
  EventNotFound,
  { readonly brand: unique symbol }
>()("EventNotFound", {
  seq: Schema.Int,
}) {}

/** The small model gave no usable answer within its retries. */
export class ConditionCheckFailed extends Schema.TaggedError<
  ConditionCheckFailed,
  { readonly brand: unique symbol }
>()("ConditionCheckFailed", { triggerId: Schema.String, cause: Schema.Defect() }) {}

/** `caw trigger tell` named a Trigger or firing that does not exist. */
export class FiringNotFound extends Schema.TaggedError<
  FiringNotFound,
  { readonly brand: unique symbol }
>()("FiringNotFound", { ref: Schema.String }) {}

/** `caw trigger tell` named a firing of a chat Trigger, which already delivers to the chat. */
export class ChatFiring extends Schema.TaggedError<ChatFiring, { readonly brand: unique symbol }>()(
  "ChatFiring",
  { ref: Schema.String },
) {}

/** `caw trigger tell` named a firing whose Background Turn has ended. */
export class FiringFinished extends Schema.TaggedError<
  FiringFinished,
  { readonly brand: unique symbol }
>()("FiringFinished", { ref: Schema.String }) {}

/** `caw trigger tell` ran as another Agent than the Trigger's. */
export class NotTriggerAgent extends Schema.TaggedError<
  NotTriggerAgent,
  { readonly brand: unique symbol }
>()("NotTriggerAgent", { ref: Schema.String, agentId: Schema.String }) {}
