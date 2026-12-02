import { Option } from "effect";
import type { Memory } from "./memory.ts";
import { scopeLabel } from "./memory.ts";

/** Roughly how many characters of pinned Memories go into a Session's system prompt. */
export const pinnedBudget = 2000;

/** Roughly how many characters the Memory index takes in a Session's system prompt. */
export const indexBudget = 1500;

/** Reserved so the overflow line always fits. */
const overflowAllowance = 120;

export interface BudgetedSection {
  /** The system prompt section, absent when there was nothing to show. */
  readonly section: Option.Option<string>;
  /** Entries left out because the budget ran out. */
  readonly omitted: number;
}

interface SectionFormat {
  readonly budget: number;
  readonly opening: string;
  readonly closing: string;
  /** Between two entries. */
  readonly separator: string;
  readonly overflowLine: (omitted: number) => string;
}

/**
 * Renders entries in the given order until the budget runs out, then says how
 * many were left out. The order is the caller's, so the same Memories always
 * produce the same prompt.
 */
const renderBudgeted = (format: SectionFormat, entries: ReadonlyArray<string>): BudgetedSection => {
  const entryBudget =
    format.budget - format.opening.length - format.closing.length - overflowAllowance;

  const shown: Array<string> = [];
  let used = 0;

  for (const entry of entries) {
    const cost = entry.length + format.separator.length;

    if (used + cost > entryBudget) {
      break;
    }

    shown.push(entry);
    used += cost;
  }

  const omitted = entries.length - shown.length;

  if (entries.length === 0) {
    return { section: Option.none(), omitted };
  }

  const body = shown.length > 0 ? [shown.join(format.separator)] : [];
  const overflow = omitted > 0 ? [format.overflowLine(omitted)] : [];

  return {
    section: Option.some([format.opening, ...body, ...overflow, format.closing].join("\n\n")),
    omitted,
  };
};

const heading = (memory: Memory): string =>
  `#${memory.id} (${scopeLabel(memory.scope)}) ${memory.title}`;

const pinnedFormat: SectionFormat = {
  budget: pinnedBudget,
  opening: "<pinned-memories>\nYour pinned Memories. memory_list shows all of them.",
  closing: "</pinned-memories>",
  separator: "\n\n",
  overflowLine: (omitted) =>
    `${omitted} more pinned Memories did not fit; unpin some or read them with memory_read.`,
};

const indexFormat: SectionFormat = {
  budget: indexBudget,
  opening:
    "<memory-index>\nYour other Memories, most recently used first. memory_read opens one; check here before saying you don't know.",
  closing: "</memory-index>",
  separator: "\n",
  overflowLine: (omitted) =>
    `${omitted} more Memories are not listed; memory_list shows them all and memory_read opens one.`,
};

/** Pinned Memories with their bodies. */
export const renderPinned = (pinned: ReadonlyArray<Memory>): BudgetedSection =>
  renderBudgeted(
    pinnedFormat,
    pinned.map((memory) => `${heading(memory)}\n${memory.body}`),
  );

/** The titles of unpinned Memories, so the agent knows what it can look up. */
export const renderIndex = (unpinned: ReadonlyArray<Memory>): BudgetedSection =>
  renderBudgeted(indexFormat, unpinned.map(heading));
