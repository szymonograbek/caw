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
import { Button } from "#components/Button";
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
import { DraftSave, PageDraft, unsavedEdit } from "../domain/pageDraft.ts";
import { ancestorsOf, subpagesOf } from "../domain/pageTree.ts";
import { agentAvatar } from "./agentAvatar.ts";
import type { CommentsButton } from "./CommentsPanel.ts";
import { KeepDraftOnLeave } from "./keepDraftOnLeave.ts";
import { NewPageButton } from "./NewPageButton.ts";
import { PageEditorMessage } from "./pageEditorMessage.ts";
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
};

type H = Html.H<PageEditorMessage>;

const PresenceView = (
  h: H,
  present: ReadonlyArray<PresentAgent>,
  agents: ReadonlyArray<AgentSummary>,
  i18n: I18n,
) =>
  AvatarStack(h, {
    label: i18n._(copy.present),
    items: present.map((agent) =>
      agentAvatar(
        agents,
        agent.agentId,
        translateWith(i18n, copy.presentAgent, { name: agent.agentName }),
      ),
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

/**
 * Says how the person's edits are doing, and nothing once they are saved. The element stays
 * while it is empty: it keeps the draft when the person leaves the Page.
 */
const SaveStatus = (h: H, draft: PageDraft, pageId: PageId, i18n: I18n) =>
  Option.match(saveStatusCopy(draft), {
    onNone: () => StatusText(h, { text: "", tone: "Quiet" }),
    onSome: (status) => StatusText(h, { text: i18n._(status.text), tone: status.tone }),
  }).onMount(KeepDraftOnLeave({ pageId, maybeEdit: unsavedEdit(draft) }));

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

export interface PageContext {
  readonly locale: Locale;
  readonly i18n: I18n;
  readonly pageId: PageId;
  readonly mainAgentName: string;
  readonly agents: ReadonlyArray<AgentSummary>;
  readonly maybeMainAgent: Option.Option<AgentSummary>;
  readonly entries: ReadonlyArray<PageEntry>;
}

const PathView = (h: H, context: PageContext) => {
  const ancestors = ancestorsOf(context.entries, context.pageId);

  return ancestors.length === 0
    ? null
    : Breadcrumb(h, {
        label: context.i18n._(copy.path),
        items: ancestors.map((page) => ({
          id: page.id,
          label: page.title,
          href: AppRoute.Page.href({ params: { pageId: page.id } }),
        })),
      });
};

const workGround = (work: PageWork, context: PageContext): CrowGround =>
  PageWork.match(work, {
    Idle: (): CrowGround => "Crimson",
    Reading: () =>
      Option.match(context.maybeMainAgent, {
        onNone: (): CrowGround => "Crimson",
        onSome: (agent) => agentCrowGround(context.agents, agent.id),
      }),
    Working: ({ agentId }) => agentCrowGround(context.agents, agentId),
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

export const SubpagesView = (h: H, context: PageContext) => {
  const subpages = subpagesOf(context.entries, context.pageId);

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
      NewPageButton(h, {
        key: "add-subpage",
        props: {
          locale: context.locale,
          maybeParentId: Option.some(context.pageId),
          label: context.i18n._(copy.addSubpage),
          variant: "Ghost",
          align: "Start",
        },
      }),
    ],
  });
};

/** The row above the Page's text, before the Page has loaded. */
export const PathBar = (h: H, context: PageContext) =>
  ColumnBar(h, { start: PathView(h, context), end: [] });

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
    start: PathView(h, context),
    end: [
      SaveStatus(h, options.draft, options.page.id, context.i18n),
      PresenceView(h, options.page.present, context.agents, context.i18n),
      options.commentsButton,
    ],
  });

export const FailedContent = (h: H, problem: ApiError["problem"], context: PageContext) => [
  PathBar(h, context),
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
