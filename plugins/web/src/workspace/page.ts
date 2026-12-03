import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Schema } from "effect";

/**
 * The one slug no Page has: `/pages/new` is the web app's address for a Page the person has
 * not named yet, so a Page called `new` could never be opened there.
 */
export const reservedPageId = "new";

/**
 * A Page's slug: lowercase words joined by `-`, unique across every Page, and never
 * `reservedPageId`. It is the file name (`<slug>.md`) and the page's address in the API
 * and the UI, so a file named `new.md` is not a Page.
 */
export const PageId = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  Schema.makeFilter((id: string) => id !== reservedPageId, {
    expected: `a slug other than "${reservedPageId}"`,
  }),
).pipe(Schema.brand("PageId"));

export type PageId = typeof PageId.Type;

/** Who is busy with a Page: nobody, the Main Agent deciding whether it asks for work, or an Agent doing it. */
export const PageWork = Schema.TaggedUnion({
  Idle: {},
  Reading: {},
  Working: { agentId: AgentId, agentName: Schema.String },
});

export type PageWork = typeof PageWork.Type;

/**
 * An Agent looking at a Page right now: one whose Turn is about the Page, or
 * one whose tools read or wrote its file. It stays until that Turn ends.
 */
export const PresentAgent = Schema.Struct({ agentId: AgentId, agentName: Schema.String });

export type PresentAgent = typeof PresentAgent.Type;

/** One Page as `GET /pages` lists it, parents before their subpages. */
export class PageEntry extends Schema.Class<PageEntry, { readonly brand: unique symbol }>(
  "PageEntry",
)({
  id: PageId,
  title: Schema.String,
  parentId: Schema.OptionFromNullOr(PageId),
  work: PageWork,
}) {}

/** One Page with its Markdown, as `GET /pages/:id` and `PUT /pages/:id` answer. */
export class Page extends Schema.Class<Page, { readonly brand: unique symbol }>("Page")({
  id: PageId,
  title: Schema.String,
  parentId: Schema.OptionFromNullOr(PageId),
  content: Schema.String,
  work: PageWork,
  /** Agents looking at the Page now, in the order they arrived. */
  present: Schema.Array(PresentAgent),
}) {}

/**
 * The Markdown a new Page starts with: its title as a heading. The web client
 * compares a Page with it to tell whether anyone has written on the Page since.
 */
export const newPageContent = (title: string): string => `# ${title}\n\n`;

/** What `POST /pages` takes: the title, and the Page it goes under. */
export const NewPage = Schema.Struct({
  title: Schema.NonEmptyString,
  parentId: Schema.OptionFromNullOr(PageId),
});

export type NewPage = typeof NewPage.Type;

/**
 * What `PUT /pages/:id` takes: the person's text, and `base`, the content that
 * text was edited from. When an Agent changed the Page since `base`, the server
 * applies the person's edit on top of the Agent's instead of overwriting it.
 */
export const PageEdit = Schema.Struct({ base: Schema.String, text: Schema.String });

export type PageEdit = typeof PageEdit.Type;

/**
 * What `POST /pages/:id/discard` takes: the content the Page must still have
 * for the server to remove it.
 */
export const PageDiscard = Schema.Struct({ expected: Schema.String });

export type PageDiscard = typeof PageDiscard.Type;

/**
 * What `POST /pages/:id/discard` answers. `Gone`: the Page no longer exists,
 * whether this call removed it or it was already gone. `Kept`: the Page stays,
 * because its content changed or it has subpages or comment threads.
 */
export const DiscardOutcome = Schema.TaggedUnion({ Gone: {}, Kept: {} });

export type DiscardOutcome = typeof DiscardOutcome.Type;

/** What `GET /workspace/stream` pushes, one Server-Sent Event each, named by `_tag`. */
export const WorkspaceEvent = Schema.TaggedUnion({
  /** A Page was added, removed, renamed or moved. */
  ChangedPages: {},
  /** A Page's content changed, by the person or by an Agent. */
  ChangedPage: { pageId: PageId },
  ChangedWork: { pageId: PageId, work: PageWork },
  /** A comment thread on the Page was added, answered, resolved or reopened, or an Agent started or stopped replying. */
  ChangedComments: { pageId: PageId },
  /** The Agents looking at the Page changed. */
  ChangedPresence: { pageId: PageId, present: Schema.Array(PresentAgent) },
  ChangedDashboard: {},
  /** An Agent was added, by the person or by an Agent with `caw agent add`. */
  ChangedAgents: {},
});

export type WorkspaceEvent = typeof WorkspaceEvent.Type;
