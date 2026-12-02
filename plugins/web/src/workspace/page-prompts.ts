import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { PageId } from "./page.ts";

/*
 * The Background Turn prompts of Page review. They are the instructions the
 * Main Agent and the assigned Agent decide from, so they say where the Page
 * is, what is new, and what each may and may not do to the person's text.
 * The Main Agent's CLAUDE.md (`main-agent.ts`) and the `pages` Guide page say
 * the same things; change them together.
 */

/** The Page a Turn is about. */
export interface PageInTurn {
  readonly id: PageId;
  readonly title: string;
  /** The Page's file, as an absolute path. */
  readonly path: string;
  /** What the person wrote since the last Page review. */
  readonly newText: string;
}

export interface Candidate {
  readonly id: AgentId;
  readonly name: string;
  readonly handle: string;
}

const pageLines = (page: PageInTurn) => [
  `Page: ${page.title} (id ${page.id})`,
  `File: ${page.path}`,
  "",
  "<new-text>",
  page.newText,
  "</new-text>",
];

/** Asks the Main Agent whether the person's new text asks for work, and to hand it to an Agent if so. */
export const triagePrompt = (page: PageInTurn, candidates: ReadonlyArray<Candidate>): string =>
  [
    "Page review: the person stopped typing on one of their Pages. Between <new-text> and </new-text> is what they wrote since the last review. Decide whether it asks for work.",
    "",
    ...pageLines(page),
    "",
    "Agents you can assign (id, name, handle):",
    ...(candidates.length === 0
      ? ["(none yet)"]
      : candidates.map((agent) => `- ${agent.id}  ${agent.name}  @${agent.handle}`)),
    "",
    "1. Read the whole Page file when the new text needs its context.",
    "2. When the new text asks for nothing, such as notes, thoughts or a list the person keeps for themselves, stop here and reply `No work.`",
    "3. When it asks for work, such as research, a comparison, a plan or a draft, choose the Agent whose purpose fits it best. An Agent's purpose is the CLAUDE.md in its Workspace, `../<agent id>/CLAUDE.md` from your working directory.",
    '4. When no Agent fits, create one: `caw agent add "<Name>" --purpose "<purpose>"` prints its id. Name it after the kind of work, such as "Homelab Researcher", and write a purpose that says what it works on and how it reports, so later Pages can reuse it.',
    `5. Assign the Page: \`caw page assign ${page.id} --agent <agent id> --brief "<what to do>"\`. The brief says in one or two sentences what to find out or produce.`,
    "",
    "Do not do the work yourself and do not edit the Page: the assigned Agent writes on it. Reply with one line saying what you decided.",
  ].join("\n");

/** Hands the Page to the Agent that does its work. */
export const workPrompt = (page: PageInTurn, brief: string): string =>
  [
    "The person asked for work on one of their Pages, and it is yours. Between <new-text> and </new-text> is what they wrote that asked for it.",
    "",
    ...pageLines(page),
    "",
    `Brief: ${brief}`,
    "",
    "Do the work fully first: research, compare and check your sources. Then write the results into the Page file:",
    "- The person's text is theirs. Never delete, reword or move it.",
    "- Add your results below the text that asked for them, or in sections you own, such as `## Findings`. You may update sections you wrote before.",
    "- Read the file right before each edit, and change it with your Edit tool. The person may be typing in it: when an edit fails because the file changed, read it again and redo the edit.",
    "- Write Markdown that reads well on its own: headings, short paragraphs, lists, tables for comparisons, and links to sources.",
    "",
    "Reply with one line saying what you added.",
  ].join("\n");

/** The brief of an Agent the person mentioned by its handle. */
export const mentionBrief = (handle: string): string =>
  `The person mentioned you (@${handle}) on this Page. Do what the new text asks of you.`;
