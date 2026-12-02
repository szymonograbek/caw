import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Option } from "effect";
import { fromString } from "foldkit/url";
import { describe, expect, test } from "vitest";
import { agentRouter, AppRoute, homeRouter, urlToAppRoute } from "./route.ts";

const routeOf = (path: string) =>
  Option.match(fromString(`http://localhost${path}`), {
    onNone: () => expect.fail(`not a URL: ${path}`),
    onSome: urlToAppRoute,
  });

describe("routes", () => {
  test("an Agent's chat prints to its path and parses back to the same route", () => {
    // Caw makes Agent ids from UUIDs, which need no escaping in a path.
    const agentId = AgentId.make("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a");
    const path = agentRouter({ locale: "en", agentId });

    expect(path).toBe("/agents/0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a");
    expect(routeOf(path)).toEqual(AppRoute.Agent({ locale: "en", agentId }));
  });

  test("home prints to / and parses back", () => {
    expect(homeRouter({ locale: "en" })).toBe("/");
    expect(routeOf("/")).toEqual(AppRoute.Home({ locale: "en" }));
  });

  test("a path no page matches is NotFound", () => {
    expect(routeOf("/agents")).toEqual(AppRoute.NotFound({ path: "/agents" }));
    expect(routeOf("/en/agents/a")._tag).toBe("NotFound");
  });
});
