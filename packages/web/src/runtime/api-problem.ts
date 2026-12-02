import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Schema } from "effect";

/**
 * Why a call to the web Channel failed, as far as the UI cares:
 * `Unavailable` when the daemon or the dev proxy did not answer,
 * `NotFound` for an Agent that does not exist, `Rejected` for any other
 * refusal, and `Unreadable` for an answer that does not match the wire format.
 */
export const ApiProblem = Schema.Literals(["Unavailable", "NotFound", "Rejected", "Unreadable"]);

export type ApiProblem = typeof ApiProblem.Type;

export class ApiError extends Schema.TaggedError<ApiError, { readonly brand: unique symbol }>()(
  "ApiError",
  { problem: ApiProblem, cause: Schema.Defect() },
) {}

/** How each problem reads to the person. */
export const problemCopy = {
  Unavailable: msg`Caw is not reachable. Check that the daemon is running.`,
  NotFound: msg`This agent does not exist.`,
  Rejected: msg`Caw refused the request.`,
  Unreadable: msg`Caw answered in a way this app cannot read.`,
} satisfies Readonly<Record<ApiProblem, MessageDescriptor>>;
