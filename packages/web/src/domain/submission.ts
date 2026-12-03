import { UiSchema } from "effect/ui";
import { ApiProblem } from "./apiProblem.ts";

export const Submission = UiSchema.TaggedEnum({
  Editing: {},
  Submitting: {},
  Failed: { problem: ApiProblem },
});

export type Submission = typeof Submission.Type;
