import { PageEntry } from "@caw/plugin-web/page";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";
import { ApiProblem } from "../../../runtime/api-problem.ts";

export const Message = defineMessageUnion({
  SucceededLoadPages: { entries: Schema.Array(PageEntry) },
  FailedLoadPages: { problem: ApiProblem },
  ClickedRetry: {},
  ClickedNewPage: {},
  ClickedMenu: {},
});

export type Message = typeof Message.Type;

/** Asks the parent for what it owns: the New page dialog, and the navigation. */
export const OutMessage = defineMessageUnion({
  RequestedNewPage: {},
  RequestedNavigation: {},
});

export type OutMessage = typeof OutMessage.Type;
