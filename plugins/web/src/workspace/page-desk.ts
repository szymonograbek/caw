import { Option, Predicate } from "effect";
import { PageWork } from "./page.ts";
import { rebase } from "./page-rebase.ts";

/*
 * Where each Page stands in Page review, as pure transitions. A Page is busy
 * from the moment a review or an assignment claims it until its work ends.
 * While it is busy the desk keeps the person's saves, so when the work ends
 * the text the person typed meanwhile can be told apart from the Agent's.
 */

/** One person's save as written: the file before it and after it. */
export interface PersonSave {
  readonly before: string;
  readonly after: string;
}

export interface DeskEntry {
  readonly work: PageWork;
  /** The person's saves since the Page became busy, oldest first. */
  readonly saves: ReadonlyArray<PersonSave>;
  /** A review came due while the Page was busy: run it once the Page is Idle. */
  readonly reviewOwed: boolean;
}

export const idle: DeskEntry = { work: PageWork.cases.Idle.make({}), saves: [], reviewOwed: false };

const isBusy = (entry: DeskEntry) => !Predicate.isTagged(entry.work, "Idle");

/** The person saved; only a busy Page needs to remember it. */
export const saved = (entry: DeskEntry, save: PersonSave): DeskEntry =>
  isBusy(entry) ? { ...entry, saves: [...entry.saves, save] } : entry;

/** A review came due: it claims an Idle Page with `work`, or is owed until the Page is Idle. */
export const reviewDue = (entry: DeskEntry, work: PageWork): [claimed: boolean, DeskEntry] =>
  isBusy(entry) ? [false, { ...entry, reviewOwed: true }] : [true, { ...entry, work }];

type Assigned = [busyWith: Option.Option<string>, DeskEntry];

/**
 * An Agent takes the Page, also while the Main Agent reads it. While another
 * Agent works on it, the entry stays and the answer names that Agent.
 */
export const assigned = (entry: DeskEntry, work: PageWork): Assigned =>
  PageWork.match(entry.work, {
    Working: ({ agentName }): Assigned => [Option.some(agentName), entry],
    Reading: (): Assigned => [Option.none(), { ...entry, work }],
    Idle: (): Assigned => [Option.none(), { ...entry, work }],
  });

/**
 * The Page as it would be without the person's saves since it became busy:
 * each save is undone on top of the newer text, newest first. What remains is
 * what the reviewer and the Agents saw or wrote, so recording it as reviewed
 * leaves the person's newer words for the next review.
 */
export const withoutSaves = (current: string, saves: ReadonlyArray<PersonSave>): string =>
  saves
    .toReversed()
    .reduce(
      (content, save) => rebase({ base: save.after, text: save.before, current: content }),
      current,
    );
