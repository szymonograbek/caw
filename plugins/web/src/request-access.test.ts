import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { apiAccess, hostAccess, RequestAccess } from "./request-access.ts";

const seed = { arbitrary: { seed: 20261203 } };

const LoopbackName = Schema.Literals(["caw.localhost", "localhost", "127.0.0.1"]);

/** What follows the name in a Host header: nothing, or a colon and a port. */
const Port = Schema.String.check(Schema.isPattern(/^(:\d{0,5})?$/));

/** Upper-cases the letters `mask` picks, so names keep their spelling but not their case. */
const withCase = (name: string, mask: number) =>
  Array.from(name, (char, index) => ((mask >> index) & 1 ? char.toUpperCase() : char)).join("");

const granted = RequestAccess.$is("Granted");

const foreignHost = RequestAccess.$is("ForeignHost");

const token = "s3cret";

describe("hostAccess", () => {
  it.prop(
    "grants a loopback name in any case, with or without a port",
    { name: LoopbackName, mask: Schema.Int, port: Port },
    ({ name, mask, port }) => granted(hostAccess(Option.some(withCase(name, mask) + port))),
    seed,
  );

  it.prop(
    "refuses every other name, whatever its port",
    { name: Schema.String.check(Schema.isPattern(/^[^:]*$/)), port: Port },
    ({ name, port }) =>
      ["caw.localhost", "localhost", "127.0.0.1"].includes(name.toLowerCase()) ||
      foreignHost(hostAccess(Option.some(name + port))),
    seed,
  );

  it("refuses names that only contain or extend a loopback name, and a missing Host", () => {
    const refused = [
      "evil.example",
      "localhost.evil.example",
      "caw.localhost.evil.example:2290",
      "127.0.0.1.nip.io",
      "evil-localhost",
      "[::1]:2290",
    ].map((name) => hostAccess(Option.some(name))._tag);

    expect(refused).toEqual(Array.from(refused, () => "ForeignHost"));
    expect(hostAccess(Option.none())._tag).toBe("ForeignHost");
  });
});

/** Header values, with the ones that matter among the arbitrary ones. */
const Header = Schema.Option(
  Schema.Union([
    Schema.Literals([
      `Bearer ${token}`,
      "Bearer other",
      token,
      "same-origin",
      "same-site",
      "cross-site",
    ]),
    Schema.String,
  ]),
);

describe("apiAccess", () => {
  it.prop(
    "grants exactly the bearer token or a same-origin page",
    { authorization: Header, secFetchSite: Header },
    ({ authorization, secFetchSite }) => {
      const expected =
        Option.contains(authorization, `Bearer ${token}`) ||
        Option.contains(secFetchSite, "same-origin");

      return granted(apiAccess({ authorization, secFetchSite }, token)) === expected;
    },
    seed,
  );

  it("refuses a wrong token and cross-site or headerless requests", () => {
    const tags = [
      { authorization: Option.some("Bearer wrong"), secFetchSite: Option.none() },
      { authorization: Option.some(token), secFetchSite: Option.none() },
      { authorization: Option.none(), secFetchSite: Option.some("cross-site") },
      { authorization: Option.none(), secFetchSite: Option.some("same-site") },
      { authorization: Option.none(), secFetchSite: Option.none() },
    ].map((credentials) => apiAccess(credentials, token)._tag);

    expect(tags).toEqual(Array.from(tags, () => "Unauthenticated"));
  });

  it("grants the token alone and a same-origin page alone", () => {
    expect(
      apiAccess(
        { authorization: Option.some(`Bearer ${token}`), secFetchSite: Option.none() },
        token,
      )._tag,
    ).toBe("Granted");
    expect(
      apiAccess({ authorization: Option.none(), secFetchSite: Option.some("same-origin") }, token)
        ._tag,
    ).toBe("Granted");
  });
});
