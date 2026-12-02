import { PageId } from "@caw/plugin-web/page";
import { Dialog } from "@foldkit/ui";
import { Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";
import { ApiProblem } from "../../../runtime/api-problem.ts";

/** Where the form is between the person filling it in and Caw creating the Page. */
export const Submission = defineTaggedUnion({
  Editing: {},
  Submitting: {},
  Failed: { problem: ApiProblem },
});

export type Submission = typeof Submission.Type;

/** The New page dialog and its form. */
export const Model = Schema.Struct({
  dialog: Dialog.Model,
  title: Schema.String,
  maybeParentId: Schema.Option(PageId),
  submission: Submission,
});

export type Model = typeof Model.Type;
