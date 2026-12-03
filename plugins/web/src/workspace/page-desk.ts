import { Array as Arr, Data, Option, Predicate } from "effect";
import { PageWork } from "./page.ts";
import { changedLines, rebase } from "./page-rebase.ts";
import { newMentions } from "./page-mentions.ts";

/*
 * Where each Page stands in Page review, as pure transitions. The desk keeps
 * every save the person made since the Page's last review, whoever else wrote
 * on the Page meanwhile, so a review reads only the person's words. A Page is
 * busy from the moment a review or an assignment claims it until its work ends.
 */

/** One person's save as written: the file before it and after it. */
export interface PersonSave {
  readonly before: string;
  readonly after: string;
}

/** What a Page is busy with: the Main Agent reading it, or an Agent working on it. */
export type BusyWork = Exclude<PageWork, { readonly _tag: "Idle" }>;

export type DeskEntry = Data.TaggedEnum<{
  Idle: {
    /** The person's saves since the last review, oldest first. */
    readonly saves: ReadonlyArray<PersonSave>;
  };
  Busy: {
    readonly work: BusyWork;
    /** The person's saves since the review that made the Page busy, oldest first. */
    readonly saves: ReadonlyArray<PersonSave>;
    /** The saves that review read; they go back to `saves` when the work fails. */
    readonly reviewing: ReadonlyArray<PersonSave>;
    /** A review came due while the Page was busy: run it once the Page is Idle. */
    readonly reviewOwed: boolean;
  };
}>;

export const DeskEntry = Data.taggedEnum<DeskEntry>();

export const idle: DeskEntry = DeskEntry.Idle({ saves: [] });

export const workOf: (entry: DeskEntry) => PageWork = DeskEntry.$match({
  Idle: () => PageWork.cases.Idle.make({}),
  Busy: ({ work }) => work,
});

/** What the person wrote since the last review, without anyone else's writing. */
export interface PersonText {
  /** The Page as it was before the first of those saves. */
  readonly before: string;
  /** The lines the person changed, as they read with only the person's edits applied. */
  readonly newText: string;
  /** Agent handles `newText` mentions that `before` did not, in order of appearance. */
  readonly mentions: ReadonlyArray<string>;
}

/**
 * Replays the person's saves on the Page as it was before the first one: each
 * save's splice goes where its surrounding text fits (see `rebase`). Agents'
 * writing between the saves is in each save's `before` and `after` alike, so
 * it is never part of a splice and never reaches the result.
 */
export const personText = (saves: ReadonlyArray<PersonSave>): PersonText => {
  if (!Arr.isReadonlyArrayNonEmpty(saves)) {
    return { before: "", newText: "", mentions: [] };
  }

  const before = saves[0].before;
  let text = before;

  for (const save of saves) {
    text = rebase({ base: save.before, text: save.after, current: text });
  }

  const newText = changedLines(before, text);

  return { before, newText, mentions: newMentions({ reviewed: before, added: newText }) };
};

/** The person saved. The save waits for the next review that reads it. */
export const saved = (entry: DeskEntry, save: PersonSave): DeskEntry =>
  DeskEntry.$match(entry, {
    Idle: ({ saves }) => DeskEntry.Idle({ saves: [...saves, save] }),
    Busy: (busy) => DeskEntry.Busy({ ...busy, saves: [...busy.saves, save] }),
  });

/**
 * A review came due. An Idle Page hands over the person's saves: when their
 * text has new lines, the Page becomes busy with the work `workFor` picks for
 * it; otherwise the saves are done with. A busy Page owes the review and
 * keeps collecting saves for it.
 */
export const reviewDue = (
  entry: DeskEntry,
  workFor: (text: PersonText) => BusyWork,
): [Option.Option<PersonText>, DeskEntry] =>
  DeskEntry.$match(entry, {
    Busy: (busy): [Option.Option<PersonText>, DeskEntry] => [
      Option.none(),
      DeskEntry.Busy({ ...busy, reviewOwed: true }),
    ],
    Idle: ({ saves }): [Option.Option<PersonText>, DeskEntry] => {
      const text = personText(saves);

      if (text.newText.trim() === "") {
        return [Option.none(), idle];
      }

      return [
        Option.some(text),
        DeskEntry.Busy({ work: workFor(text), saves: [], reviewing: saves, reviewOwed: false }),
      ];
    },
  });

export type AssignOutcome = Data.TaggedEnum<{
  Refused: { readonly agentName: string };
  Took: { readonly text: PersonText };
}>;

export const AssignOutcome = Data.taggedEnum<AssignOutcome>();

/**
 * An Agent takes the Page, also while the Main Agent reads it; it gets the
 * text the review read. An assignment outside a review reads nothing: the
 * person's saves stay for their own review. While another Agent works on the
 * Page, the entry stays and the answer names that Agent.
 */
export const assigned = (entry: DeskEntry, work: BusyWork): [AssignOutcome, DeskEntry] =>
  DeskEntry.$match(entry, {
    Idle: ({ saves }): [AssignOutcome, DeskEntry] => [
      AssignOutcome.Took({ text: personText([]) }),
      DeskEntry.Busy({ work, saves, reviewing: [], reviewOwed: false }),
    ],
    Busy: (busy): [AssignOutcome, DeskEntry] => {
      if (Predicate.isTagged(busy.work, "Working")) {
        return [AssignOutcome.Refused({ agentName: busy.work.agentName }), entry];
      }

      return [
        AssignOutcome.Took({ text: personText(busy.reviewing) }),
        DeskEntry.Busy({ ...busy, work }),
      ];
    },
  });

/** The next Agent of a review that mentioned several takes over the busy Page. */
export const handedOver = (entry: DeskEntry, work: BusyWork): DeskEntry =>
  DeskEntry.$match(entry, {
    Idle: () => entry,
    Busy: (busy) => DeskEntry.Busy({ ...busy, work }),
  });

/**
 * The busy period ends when `ends` holds for its work. After failed work the
 * saves it read are unread again, so the next review reads them. Answers
 * whether a review is owed.
 */
export const finished = (
  entry: DeskEntry,
  { ends, succeeded }: { readonly ends: (work: BusyWork) => boolean; readonly succeeded: boolean },
): [reviewOwed: boolean, DeskEntry] =>
  DeskEntry.$match(entry, {
    Idle: (): [boolean, DeskEntry] => [false, entry],
    Busy: (busy): [boolean, DeskEntry] => {
      if (!ends(busy.work)) {
        return [false, entry];
      }

      const saves = succeeded ? busy.saves : [...busy.reviewing, ...busy.saves];

      return [busy.reviewOwed, DeskEntry.Idle({ saves })];
    },
  });
