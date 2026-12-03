import type { PageEntry, PresentAgent } from "@caw/plugin-web/page";
import { PageId, PageWork } from "@caw/plugin-web/page";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { AvatarStack } from "#components/Avatar";
import { BoardSection } from "#components/Board";
import { Breadcrumb } from "#components/Breadcrumb";
import { Button } from "#components/Button";
import type { CrowGround } from "#components/Crow";
import { Crow } from "#components/Crow";
import { Hero } from "#components/Hero";
import { ActionNotice } from "#components/Notice";
import { ScrollingPage } from "#components/PageLayout";
import { StatusBanner } from "#components/StatusBanner";
import { StatusText } from "#components/StatusText";
import { TopBar } from "#components/TopBar";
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
import { KeepDraftOnLeave } from "./keepDraftOnLeave.ts";
import { NewPageButton } from "./NewPageButton.ts";
import { PageEditorMessage } from "./pageEditorMessage.ts";
import { workLabel } from "./workLabel.ts";

const copy = {
  untitled: msg`Page`,
  loadFailed: msg`This page did not open`,
  notFound: msg`This page does not exist. It may have been moved or removed.`,
  retry: msg`Try again`,
  path: msg`Where this page sits`,
  saved: msg`Saved`,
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
    Synced: () => ({ text: copy.saved, tone: "Quiet" as const }),
    Edited: ({ save }) =>
      DraftSave.match(save, {
        Waiting: () => ({ text: copy.unsaved, tone: "Quiet" as const }),
        Saving: () => ({ text: copy.saving, tone: "Quiet" as const }),
        Failed: () => ({ text: copy.notSaved, tone: "Problem" as const }),
      }),
  });

export const SaveStatus = (h: H, draft: PageDraft, pageId: PageId, i18n: I18n) => {
  const status = saveStatusCopy(draft);

  return StatusText(h, { text: i18n._(status.text), tone: status.tone }).onMount(
    KeepDraftOnLeave({ pageId, maybeEdit: unsavedEdit(draft) }),
  );
};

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

export const Header = <A extends View.Children<PageEditorMessage>>(
  h: H,
  title: string,
  present: ReadonlyArray<PresentAgent>,
  context: PageContext,
  status: A,
) =>
  TopBar(h, {
    title,
    maybeStatus: Option.none(),
    actions: [PresenceView(h, present, context.agents, context.i18n), ...status],
  });

export const PathView = (h: H, context: PageContext) => {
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

export const listedTitle = (context: PageContext) =>
  Option.fromNullishOr(context.entries.find((entry) => entry.id === context.pageId)).pipe(
    Option.map((entry) => entry.title),
    Option.filter((title) => title.length > 0),
    Option.getOrElse(() => context.i18n._(copy.untitled)),
  );

export const FailedView = (h: H, problem: ApiError["problem"], context: PageContext) =>
  ScrollingPage(h, {
    header: Header(h, listedTitle(context), [], context, []),
    content: [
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
    ],
  });
