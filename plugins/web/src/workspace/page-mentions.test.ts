import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { handleOf, newMentions } from "./page-mentions.ts";

/** Agent names as people write them: words in any case, with spaces, accents and punctuation. */
const AgentName = Schema.String.check(Schema.isPattern(/^[A-Za-zÀ-ž0-9 ._-]{1,24}$/));

const seed = { arbitrary: { seed: 20261202 } };

describe("handleOf", () => {
  it("lowercases the name and joins its words with -", () => {
    expect(handleOf("Homelab Researcher")).toBe("homelab-researcher");
    expect(handleOf("Gęślą  Jaźń!")).toBe("gesla-jazn");
  });

  it.prop(
    "is a handle a mention of it names",
    { name: AgentName },
    ({ name }) => {
      const handle = handleOf(name);

      return (
        handle === "" ||
        newMentions({ reviewed: "", added: `Ask @${handle}, please.` })[0] === handle
      );
    },
    seed,
  );
});

describe("newMentions", () => {
  it("names the Agents the new text mentions that the reviewed text did not", () => {
    expect(
      newMentions({
        reviewed: "@shopping found three deals.",
        added: "Let's find the best deal for this iPad @shopping and ask @Homelab-Researcher too.",
      }),
    ).toEqual(["homelab-researcher"]);
  });

  it("ignores email addresses", () => {
    expect(newMentions({ reviewed: "", added: "write to me@shopping.com" })).toEqual([]);
  });

  it("names each Agent once", () => {
    expect(newMentions({ reviewed: "", added: "@shopping and again @shopping" })).toEqual([
      "shopping",
    ]);
  });
});
