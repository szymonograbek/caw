import type { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import type { AgentId, ConversationId } from "@gloaming/caw-plugin-sdk/ids";
import { Option } from "effect";
import type { PageId } from "./page.ts";

/*
 * The Background Turn prompts of Page review. They are the instructions the
 * Main Agent and the assigned Agent decide from, so they say where the Page
 * is, what is new, and what each may and may not do to the person's text.
 * The Main Agent's role instructions (`mainAgentInstructions` in
 * `main-agent.ts`) and the `pages` Guide page say the same things; change
 * them together.
 */

/** The Page a Turn is about. */
export interface PageInTurn {
  readonly id: PageId;
  readonly title: string;
  /** The Page's file, as an absolute path. */
  readonly path: string;
  /** What the person wrote since the last Page review, without Agents' writing; empty for work assigned outside a review. */
  readonly newText: string;
}

export interface Candidate {
  readonly id: AgentId;
  readonly name: string;
  readonly handle: string;
  readonly description: Option.Option<AgentDescription>;
}

export const candidateLine = (agent: Candidate) =>
  `- ${agent.id}  ${agent.name}  @${agent.handle}  ${Option.getOrElse(agent.description, () => "(no description)")}`;

const pageLines = (page: PageInTurn) => [
  `Page: ${page.title} (id ${page.id})`,
  `File: ${page.path}`,
  ...(page.newText === "" ? [] : ["", "<new-text>", page.newText, "</new-text>"]),
];

/**
 * When to keep results on a Page of their own, and how to keep them current.
 * `chat` is the Agent's web chat, where a Schedule's runs arrive: a Background
 * Turn has no Conversation for `caw schedule add` to default to.
 */
export const newPageLines = (parent: PageId, chat: ConversationId) => [
  `- When results are something the person will come back to, such as tracked offers, a comparison or a log, keep them on a Page of their own: \`caw page add "<title>" --parent ${parent}\` creates a subpage of this Page and prints its id and file.`,
  `- For tracking that repeats, such as offers checked every day, also add a Schedule that updates that Page: \`caw schedule add --cron "<expr>" --timezone <zone> --conversation ${chat} --prompt "<what to check, and the id of the Page to update>"\`. Its runs arrive in your web chat; \`caw guide schedule\` has the details.`,
];

/** Asks the Main Agent whether the person's new text asks for work, and to hand it to an Agent if so. */
export const triagePrompt = (page: PageInTurn, candidates: ReadonlyArray<Candidate>): string =>
  [
    "Page review: the person stopped typing on one of their Pages. Between <new-text> and </new-text> is what they wrote since the last review. Decide whether it asks for work.",
    "",
    ...pageLines(page),
    "",
    "Agents you can assign (id, name, handle, description):",
    ...(candidates.length === 0 ? ["(none yet)"] : candidates.map(candidateLine)),
    "",
    "1. Read the whole Page file when the new text needs its context.",
    "2. When the new text asks for nothing, such as notes, thoughts or a list the person keeps for themselves, stop here and reply `No work.`",
    '3. When it asks for work, such as research, a comparison, a plan or a draft, choose the Agent whose description fits it best. An Agent with no description has not said what it does: `caw agent list` prints its Workspace, and the CLAUDE.md there is its purpose. When you choose such an Agent, give it a description first with `caw agent set --agent <agent id> --description "<one line>"`.',
    '4. When no Agent fits, create one: `caw agent add "<Name>" --purpose "<purpose>" --description "<one line>"` prints its id. Name it after the kind of work, such as "Homelab Researcher". Write a purpose that says what it works on and how it reports, and a description of one line, at most 200 characters, that says what it does, so later Pages can reuse it.',
    `5. Assign the Page: \`caw page assign ${page.id} --agent <agent id> --brief "<what to do>"\`. The brief says in one or two sentences what to find out or produce.`,
    "",
    "Do not do the work yourself and do not edit the Page: the assigned Agent writes on it. Reply with one line saying what you decided.",
  ].join("\n");

/** Hands the Page to the Agent that does its work. */
export const workPrompt = (page: PageInTurn, brief: string, chat: ConversationId): string =>
  [
    page.newText === ""
      ? "You were asked to work on one of the person's Pages, and the brief says what to do."
      : "The person asked for work on one of their Pages, and it is yours. Between <new-text> and </new-text> is what they wrote that asked for it.",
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
    ...newPageLines(page.id, chat),
    "",
    "Reply with one line saying what you added.",
  ].join("\n");

/** The brief of an Agent the person mentioned by its handle. */
export const mentionBrief = (handle: string): string =>
  `The person mentioned you (@${handle}) on this Page. Do what the new text asks of you.`;
