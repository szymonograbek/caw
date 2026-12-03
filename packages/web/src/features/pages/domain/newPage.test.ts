import { PageId } from "@caw/plugin-web/page";
import { assert, describe, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { creationOf, draftTitle, emptyDraft, isBlankDraft } from "./newPage.ts";

const homelab = PageId.make("homelab");

/** A draft as the editor writes it: a title heading or none, then any body. */
const Draft = Schema.Struct({
  maybeTitle: Schema.Option(Schema.String),
  body: Schema.String,
});

const textOf = ({ maybeTitle, body }: typeof Draft.Type) =>
  Option.match(maybeTitle, {
    onNone: () => body,
    onSome: (title) => `# ${title}\n\n${body}`,
  });

describe("a draft's title", () => {
  it("is the text of a first-line `# ` heading", () => {
    assert.deepStrictEqual(draftTitle("# Homelab\n\nFind a quiet GPU"), Option.some("Homelab"));
    assert.deepStrictEqual(draftTitle("#   Homelab  \n"), Option.some("Homelab"));
    assert.deepStrictEqual(draftTitle("# 🌱"), Option.some("🌱"));
  });

  it("is missing while the heading is empty, or the first line is not one", () => {
    assert.deepStrictEqual(draftTitle(emptyDraft), Option.none());
    assert.deepStrictEqual(draftTitle("#  \n\nBody"), Option.none());
    assert.deepStrictEqual(draftTitle("Body first\n\n# Later"), Option.none());
    assert.deepStrictEqual(draftTitle("## Smaller heading"), Option.none());
    assert.deepStrictEqual(draftTitle("#hashtag"), Option.none());
  });
});

describe("a blank draft", () => {
  it("has no title and nothing but spaces below it", () => {
    assert.isTrue(isBlankDraft(emptyDraft));
    assert.isTrue(isBlankDraft(""));
    assert.isTrue(isBlankDraft("# \n\n  \n"));
  });

  it("stops being blank at its first title or body character", () => {
    assert.isFalse(isBlankDraft("# H"));
    assert.isFalse(isBlankDraft("# \n\nA"));
    assert.isFalse(isBlankDraft("A"));
  });
});

describe("the Page a draft becomes", () => {
  it("keeps a named draft as written, under its parent", () => {
    assert.deepStrictEqual(
      creationOf("# Homelab\n\nFind a GPU", Option.some(homelab), "Untitled"),
      {
        title: "Homelab",
        parentId: Option.some(homelab),
        content: "# Homelab\n\nFind a GPU",
      },
    );
  });

  it("gives a draft with only a body the untitled heading above it", () => {
    assert.deepStrictEqual(creationOf("# \n\nFind a GPU", Option.none(), "Untitled"), {
      title: "Untitled",
      parentId: Option.none(),
      content: "# Untitled\n\nFind a GPU",
    });
    assert.strictEqual(
      creationOf("Find a GPU", Option.none(), "Untitled").content,
      "# Untitled\n\nFind a GPU",
    );
  });

  it.prop(
    "is titled with the heading its content starts with, whatever the draft held",
    { draft: Draft },
    ({ draft }) => {
      const creation = creationOf(textOf(draft), Option.none(), "Untitled");

      assert.deepStrictEqual(draftTitle(creation.content), Option.some(creation.title));
    },
    { arbitrary: { seed: 20261203, runs: 500 } },
  );
});
