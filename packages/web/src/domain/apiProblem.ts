import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Schema } from "effect";

export const ApiProblem = Schema.Literals(["Unavailable", "NotFound", "Rejected", "Unreadable"]);

export type ApiProblem = typeof ApiProblem.Type;

export class ApiError extends Schema.TaggedError<ApiError, { readonly brand: unique symbol }>()(
  "ApiError",
  { problem: ApiProblem, cause: Schema.Defect() },
) {}

export const problemCopy = {
  Unavailable: msg`Caw is not reachable. Check that the daemon is running.`,
  NotFound: msg`This agent does not exist.`,
  Rejected: msg`Caw refused the request.`,
  Unreadable: msg`Caw answered in a way this app cannot read.`,
} satisfies Readonly<Record<ApiProblem, MessageDescriptor>>;
