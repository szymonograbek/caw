import { PageEntry } from "@caw/plugin-web/page";
import { Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";
import { ApiProblem } from "../../../runtime/api-problem.ts";
import { Refresh } from "../../../shared/refresh.ts";

/** The Pages as Caw last listed them, parents before their subpages. */
export const PageList = defineTaggedUnion({
  Loading: {},
  Failed: { problem: ApiProblem },
  Loaded: { entries: Schema.Array(PageEntry) },
});

export type PageList = typeof PageList.Type;

/** Every Page, and whether a reload of the list is in flight. */
export const Model = Schema.Struct({ list: PageList, refresh: Refresh });

export type Model = typeof Model.Type;

/** The listed Pages; none until the list has loaded. */
export const entriesOf = (model: Model): ReadonlyArray<PageEntry> =>
  PageList.match(model.list, {
    Loading: () => [],
    Failed: () => [],
    Loaded: ({ entries }) => entries,
  });
