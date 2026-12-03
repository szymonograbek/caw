import { Dialog } from "@foldkit/ui";
import { Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";
import { ApiProblem } from "../../runtime/api-problem.ts";

/** Where the form is between the person filling it in and Caw creating the Agent. */
export const Submission = defineTaggedUnion({
  Editing: {},
  Submitting: {},
  Failed: { problem: ApiProblem },
});

export type Submission = typeof Submission.Type;

/** The New agent dialog and its form. */
export const Model = Schema.Struct({
  dialog: Dialog.Model,
  name: Schema.String,
  purpose: Schema.String,
  description: Schema.String,
  submission: Submission,
});

export type Model = typeof Model.Type;
