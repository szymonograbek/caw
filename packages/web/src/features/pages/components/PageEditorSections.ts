import type { Page, PageEntry, PresentAgent } from "@caw/plugin-web/page";
import { PageId, PageWork } from "@caw/plugin-web/page";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";
import type { Html } from "effect/ui/html";
import { AvatarStack } from "#components/Avatar";
import { BoardSection } from "#components/Board";
import { Breadcrumb } from "#components/Breadcrumb";
import { Button, ButtonLink } from "#components/Button";
import type { CrowGround } from "#components/Crow";
import { Crow } from "#components/Crow";
import { Hero } from "#components/Hero";
import { ActionNotice } from "#components/Notice";
import { ColumnBar } from "#components/PageLayout";
import { StatusBanner } from "#components/StatusBanner";
import { StatusText } from "#components/StatusText";
import { TreeList } from "#components/TreeList";
import type { ApiError } from "#domain/apiProblem";
import { problemCopy } from "#domain/apiProblem";
import type { Locale } from "../../../i18n/locales.ts";
import { translateWith } from "../../../i18n/translate.ts";
import { AppRoute } from "../../../routes.ts";
import { agentCrowGround } from "../../agents/domain/agentCrow.ts";
import { Creation } from "../domain/editorPage.ts";
import { DraftSave, PageDraft, unsavedEdit } from "../domain/pageDraft.ts";
import { ancestorsOf, pathAbove, subpagesOf } from "../domain/pageTree.ts";
import { agentAvatar } from "./agentAvatar.ts";
import type { CommentsButton } from "./CommentsPanel.ts";
import { PageEditorMessage } from "./pageEditorMessage.ts";
import { SaveOnLeave } from "./saveOnLeave.ts";
import { workLabel } from "./workLabel.ts";

const copy = {
  loadFailed: msg`This page did not open`,
  notFound: msg`This page does not exist. It may have been moved or removed.`,
  retry: msg`Try again`,
  path: msg`Where this page sits`,
  unsaved: msg`Unsaved changes`,
  saving: msg`Saving…`,
  notSaved: msg`Not saved`,
  saveFailed: msg({ message: "Your changes are not saved yet. {reason}" }),
  retrySave: msg`Save again`,
  present: msg`Agents on this page`,
  presentAgent: msg({ message: "{name} is on this page" }),
  presentMore: msg({
    message:
      "{count, plural, one {# more agent is on this page} other {# more agents are on this page}}",
  }),
  presentMoreCount: msg({ message: "+{count}" }),
  subpages: msg`Subpages`,
  addSubpage: msg`Add subpage`,
  createFailed: msg({ message: "This page is not created yet. {reason}" }),
  parentGone: msg`The page it goes under no longer exists.`,
  createAtTop: msg`Create it at the top level`,
};

type H = Html.H<PageEditorMessage>;

const PresenceView = (h: H, present: ReadonlyArray<PresentAgent>, i18n: I18n) =>
  AvatarStack(h, {
    label: i18n._(copy.present),
    items: present.map((agent) =>
      agentAvatar(agent.agentId, translateWith(i18n, copy.presentAgent, { name: agent.agentName })),
    ),
    overflow: (hidden) => ({
      text: translateWith(i18n, copy.presentMoreCount, { count: i18n.number(hidden.length) }),
      label: i18n._({ ...copy.presentMore, values: { count: hidden.length } }),
    }),
  });

const saveStatusCopy = (draft: PageDraft) =>
  PageDraft.match(draft, {
    Synced: () => Option.none(),
    Edited: ({ save }) =>
      DraftSave.match(save, {
        Waiting: () => Option.some({ text: copy.unsaved, tone: "Quiet" as const }),
        Saving: () => Option.some({ text: copy.saving, tone: "Quiet" as const }),
        Failed: () => Option.some({ text: copy.notSaved, tone: "Problem" as const }),
      }),
  });

const creationStatusCopy = (creation: Creation) =>
  Creation.match(creation, {
    Writing: () => Option.none(),
    Creating: () => Option.some({ text: copy.saving, tone: "Quiet" as const }),
    Failed: () => Option.some({ text: copy.notSaved, tone: "Problem" as const }),
  });

const statusText = (
  h: H,
  maybeStatus: Option.Option<{
    readonly text: typeof copy.saving;
    readonly tone: "Quiet" | "Problem";
  }>,
  i18n: I18n,
) =>
  Option.match(maybeStatus, {
    onNone: () => StatusText(h, { text: "", tone: "Quiet" }),
    onSome: (status) => StatusText(h, { text: i18n._(status.text), tone: status.tone }),
  });

/**
 * Says how the person's edits are doing, and nothing once they are saved. The element stays
 * while it is empty: when the person leaves the Page, it saves an edit not saved yet.
 */
const SaveStatus = (h: H, draft: PageDraft, page: Page, i18n: I18n) =>
  statusText(h, saveStatusCopy(draft), i18n).onMount(
    SaveOnLeave({ pageId: page.id, maybeEdit: unsavedEdit(draft) }),
  );

export const SaveProblem = (h: H, draft: PageDraft, i18n: I18n) =>
  PageDraft.match(draft, {
    Synced: () => null,
    Edited: ({ save }) =>
      DraftSave.match(save, {
        Waiting: () => null,
        Saving: () => null,
        Failed: ({ problem }) =>
          ActionNotice(h, {
            text: translateWith(i18n, copy.saveFailed, { reason: i18n._(problemCopy[problem]) }),
            tone: "Problem",
            actionLabel: i18n._(copy.retrySave),
            onAction: PageEditorMessage.ClickedRetrySave(),
          }),
      }),
  });

/** Why the server refused a draft, and Try again. */
export const CreateProblem = (h: H, creation: Creation, i18n: I18n) =>
  Creation.match(creation, {
    Writing: () => null,
    Creating: () => null,
    Failed: ({ problem }) =>
      ActionNotice(h, {
        text: translateWith(i18n, copy.createFailed, {
          reason: i18n._(problem === "NotFound" ? copy.parentGone : problemCopy[problem]),
        }),
        tone: "Problem",
        actionLabel: i18n._(problem === "NotFound" ? copy.createAtTop : copy.retry),
        onAction: PageEditorMessage.ClickedRetryCreate(),
      }),
  });

export interface PageContext {
  readonly locale: Locale;
  readonly i18n: I18n;
  readonly mainAgentName: string;
  readonly maybeMainAgent: Option.Option<AgentSummary>;
  readonly entries: ReadonlyArray<PageEntry>;
}

/** Where a Page sits: `ancestors`, from the top down to its parent. */
const PathView = (h: H, context: PageContext, ancestors: ReadonlyArray<PageEntry>) =>
  ancestors.length === 0
    ? null
    : Breadcrumb(h, {
        label: context.i18n._(copy.path),
        items: ancestors.map((page) => ({
          id: page.id,
          label: page.title,
          href: AppRoute.Page.href({ params: { pageId: page.id } }),
        })),
      });

const workGround = (work: PageWork, context: PageContext): CrowGround =>
  PageWork.match(work, {
    Idle: (): CrowGround => "Crimson",
    Reading: () =>
      Option.match(context.maybeMainAgent, {
        onNone: (): CrowGround => "Crimson",
        onSome: (agent) => agentCrowGround(agent.id),
      }),
    Working: ({ agentId }) => agentCrowGround(agentId),
  });

export const WorkView = (h: H, work: PageWork, context: PageContext) =>
  Option.match(workLabel(work, context.mainAgentName, context.i18n), {
    onNone: () => null,
    onSome: (text) =>
      StatusBanner(h, {
        text,
        face: Crow(h, { ground: workGround(work, context), size: "Small", isCalling: true }),
      }),
  });

export const SubpagesView = (h: H, context: PageContext, pageId: PageId) => {
  const subpages = subpagesOf(context.entries, pageId);

  return BoardSection(h, {
    title: context.i18n._(copy.subpages),
    emphasis: "Quiet",
    children: [
      subpages.length === 0
        ? null
        : TreeList(h, {
            label: context.i18n._(copy.subpages),
            items: subpages.map((page) => ({
              id: page.id,
              label: page.title,
              href: AppRoute.Page.href({ params: { pageId: page.id } }),
              maybeStatus: workLabel(page.work, context.mainAgentName, context.i18n),
              children: [],
            })),
          }),
      h.div.children(
        ButtonLink(h, {
          label: context.i18n._(copy.addSubpage),
          variant: "Ghost",
          href: AppRoute.NewPage.href({ search: { parent: pageId } }),
          maybeIcon: Option.some("plus"),
        }),
      ),
    ],
  });
};

/** The row above the Page's text, before the Page has loaded: where the Page list puts it. */
export const PathBar = (h: H, context: PageContext, pageId: PageId) =>
  ColumnBar(h, {
    start: PathView(h, context, ancestorsOf(context.entries, pageId)),
    end: [],
  });

/** The row above a draft's text: where it will go, and how its creation is doing. */
export const DraftBar = (
  h: H,
  context: PageContext,
  draft: { readonly maybeParentId: Option.Option<PageId>; readonly creation: Creation },
) =>
  ColumnBar(h, {
    start: PathView(h, context, pathAbove(context.entries, draft.maybeParentId)),
    end: [statusText(h, creationStatusCopy(draft.creation), context.i18n)],
  });

/** The row above the Page's text: where it sits, how its save is going, and who is on it. */
export const PageBar = (
  h: H,
  context: PageContext,
  options: {
    readonly page: Page;
    readonly draft: PageDraft;
    readonly commentsButton: ReturnType<typeof CommentsButton>;
  },
) =>
  ColumnBar(h, {
    start: PathView(h, context, pathAbove(context.entries, options.page.parentId)),
    end: [
      SaveStatus(h, options.draft, options.page, context.i18n),
      PresenceView(h, options.page.present, context.i18n),
      options.commentsButton,
    ],
  });

export const FailedContent = (
  h: H,
  problem: ApiError["problem"],
  context: PageContext,
  pageId: PageId,
) => [
  PathBar(h, context, pageId),
  Hero(h, {
    art: Crow(h, { ground: "Crimson", size: "Large", isCalling: false }),
    title: context.i18n._(copy.loadFailed),
    subtitle: context.i18n._(problem === "NotFound" ? copy.notFound : problemCopy[problem]),
    content: [
      Button(h, {
        label: context.i18n._(copy.retry),
        variant: "Secondary",
        onPress: PageEditorMessage.ClickedRetryLoad(),
        isDisabled: false,
        maybeIcon: Option.some("retry"),
        isWide: false,
      }),
    ],
  }),
];
