import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { ClientLookup, clientLookup } from "./client-lookup.ts";

const seed = { arbitrary: { seed: 20261203 } };

/** The path a lookup names, when it names one. */
const named = (lookup: ClientLookup) =>
  ClientLookup.$match(lookup, {
    Asset: ({ path }) => path,
    FileOrRoute: ({ path }) => path,
    Route: () => "",
  });

describe("clientLookup", () => {
  it("serves hashed assets, root files and client routes", () => {
    expect(clientLookup("/assets/index-fqT0Lc7A.js")).toEqual(
      ClientLookup.Asset({ path: "assets/index-fqT0Lc7A.js" }),
    );
    expect(clientLookup("/icon.svg?v=2")).toEqual(ClientLookup.FileOrRoute({ path: "icon.svg" }));
    expect(clientLookup("/pages/trip-2")).toEqual(
      ClientLookup.FileOrRoute({ path: "pages/trip-2" }),
    );
    expect(clientLookup("/")).toEqual(ClientLookup.Route());
    expect(clientLookup("/pages/")).toEqual(ClientLookup.Route());
  });

  it("names no file for parent folders, hidden files or encoded separators", () => {
    const urls = [
      "/../caw.db",
      "/assets/../../secret",
      "/.env",
      "/assets/.hidden",
      "/%2e%2e/caw.db",
      "/assets%2f..%2fx",
      "/a\\b",
    ];

    expect(urls.map(clientLookup)).toEqual(urls.map(() => ClientLookup.Route()));
  });

  it.prop(
    "names only paths made of plain segments, none of them starting with a dot",
    { url: Schema.String },
    ({ url }) =>
      named(clientLookup(url))
        .split("/")
        .every((segment) => segment === "" || /^[\w-][\w.-]*$/.test(segment)),
    seed,
  );

  it.prop(
    "ignores the query and the leading slashes",
    {
      path: Schema.String.check(Schema.isPattern(/^[a-z]{1,8}(\/[a-z]{1,8}){0,3}$/)),
      query: Schema.String,
    },
    ({ path, query }) => named(clientLookup(`//${path}?${query}`)) === path,
    seed,
  );
});
