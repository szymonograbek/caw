import { describe, expect, it } from "@effect/vitest";
import { Option, Predicate, Schema } from "effect";
import type { PersonSave } from "./page-desk.ts";
import { finished, idle, personText, reviewDue, saved } from "./page-desk.ts";
import { PageWork } from "./page.ts";

/** The Page and the person's words use `a`, `b`, `#`, spaces and newlines; Agents write `x` and `y`. */
const Text = Schema.String.check(Schema.isPattern(/^[ab# \n]{0,40}$/));

const Words = Schema.String.check(Schema.isPattern(/^[ab ]{0,8}$/));

const AgentText = Schema.String.check(Schema.isPattern(/^[xy #]{1,12}$/));

const Cut = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

/**
 * Someone adds a line to the Page at the line start `cut` picks: the person
 * types `«words»`, or an Agent writes its text. Lines keep them apart, because
 * the review reads whole lines: an Agent's words on a line the person typed in
 * are the person's context.
 */
const PersonStep = Schema.TaggedStruct("Person", { words: Words, cut: Cut });

const Step = Schema.Union([
  PersonStep,
  Schema.TaggedStruct("Agent", { text: AgentText, cut: Cut }),
]);

const seed = { arbitrary: { seed: 20261203 } };

const insertLineAt = (page: string, cut: number, line: string) => {
  const starts = [0, ...Array.from(page.matchAll(/\n/g), (match) => match.index + 1)];
  const at = starts[Math.min(starts.length - 1, Math.floor(starts.length * cut))] ?? 0;

  return `${page.slice(0, at)}${line}\n${page.slice(at)}`;
};

/** Plays the steps on the file and returns the person's saves, as the server records them. */
const play = (base: string, steps: ReadonlyArray<typeof Step.Type>) => {
  let file = base;
  const saves: Array<PersonSave> = [];

  for (const step of steps) {
    if (Predicate.isTagged(step, "Agent")) {
      file = insertLineAt(file, step.cut, step.text);
    } else {
      const after = insertLineAt(file, step.cut, `«${step.words}»`);

      saves.push({ before: file, after });
      file = after;
    }
  }

  return saves;
};

describe("personText", () => {
  it.prop(
    "reads every word the person typed and nothing an Agent wrote between the saves",
    { base: Text, first: PersonStep, steps: Schema.Array(Step) },
    ({ base, first, steps }) => {
      const saves = play(base, [first, ...steps]);
      const { newText } = personText(saves);
      const typed = 1 + steps.filter(Predicate.isTagged("Person")).length;

      return !/[xy]/.test(newText) && newText.split("«").length - 1 === typed;
    },
    seed,
  );

  it("reads the person's line after an Agent appended a section", () => {
    const saves = [
      { before: "# Trip\n\n", after: "# Trip\n\nFind a hotel.\n" },
      {
        before: "# Trip\n\nFind a hotel.\n## Findings\n\nThree hotels.\n",
        after: "# Trip\n\nFind a hotel.\nAlso a car.\n## Findings\n\nThree hotels.\n",
      },
    ];

    expect(personText(saves).newText).toBe("Find a hotel.\nAlso a car.");
  });

  it("names the mentions the person added, not ones the Page had", () => {
    const saves = [{ before: "Ask @shopping.\n", after: "Ask @shopping.\nAnd @homelab.\n" }];

    expect(personText(saves).mentions).toEqual(["homelab"]);
  });
});

const reading = () => PageWork.cases.Reading.make({});

describe("the desk", () => {
  const save = { before: "", after: "Plan a trip.\n" };

  it("keeps saves made while busy for the review that comes due then", () => {
    const [, busy] = reviewDue(saved(idle, save), reading);
    const [, owing] = reviewDue(saved(busy, { before: "x", after: "x y" }), reading);
    const [owed, done] = finished(owing, { ends: () => true, succeeded: true });

    expect(owed).toBe(true);
    expect(done.saves).toEqual([{ before: "x", after: "x y" }]);
  });

  it("gives a failed review's saves back, before the newer ones", () => {
    const [, busy] = reviewDue(saved(idle, save), reading);
    const newer = { before: "x", after: "x y" };
    const [, done] = finished(saved(busy, newer), { ends: () => true, succeeded: false });

    expect(done.saves).toEqual([save, newer]);
  });

  it("drops saves that add nothing, without becoming busy", () => {
    const [text, after] = reviewDue(saved(idle, { before: "a\n", after: "a\n" }), reading);

    expect(Option.isNone(text)).toBe(true);
    expect(after).toEqual(idle);
  });
});
