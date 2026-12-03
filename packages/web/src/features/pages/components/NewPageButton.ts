import { ListPages } from "#queries/ListPages";
import { Page, PageId } from "@caw/plugin-web/page";
import { msg } from "@lingui/core/macro";
import { Effect, Layer, Option, Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "#components/Button";
import { ActionNotice, ActionWithNotice } from "#components/Notice";
import { ApiProblem, problemCopy } from "#domain/apiProblem";
import { i18nFor } from "../../../i18n/i18n.ts";
import { LocaleSchema } from "../../../i18n/localePrefix.ts";
import { translateWith } from "../../../i18n/translate.ts";
import { AppRoute } from "../../../routes.ts";
import { CawApi } from "../../../services/CawApi.ts";
import { untitled } from "../domain/newPage.ts";

const copy = {
  creating: msg`Creating…`,
  failed: msg({ message: "The page was not created. {reason}" }),
  retry: msg`Try again`,
};

const AppNavigation = Router.navigable(AppRoute);

export const NewPageButtonMessage = UiSchema.TaggedEnum({
  ClickedCreate: { title: Schema.String },
  SucceededCreatePage: { page: Page },
  FailedCreatePage: { problem: ApiProblem },
});

export class CreatePage extends Command.Service<CreatePage>()("pages/CreatePage", {
  args: { title: Schema.String, parentId: Schema.Option(PageId) },
  success: NewPageButtonMessage,
  invalidates: () => [ListPages],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return (page) =>
        api.createPage(page).pipe(
          Effect.match({
            onSuccess: (created) => NewPageButtonMessage.SucceededCreatePage({ page: created }),
            onFailure: ({ problem }) => NewPageButtonMessage.FailedCreatePage({ problem }),
          }),
        );
    }),
  );
}

export const PageCreation = UiSchema.TaggedEnum({
  Idle: {},
  Creating: {},
  Failed: { problem: ApiProblem },
});

/**
 * Creates an untitled Page in one click, under `maybeParentId` or at the top, and opens it.
 * The button stays busy until the new Page opens, and a failure shows beside it with a retry.
 */
export const NewPageButtonNoDeps = Html.component({
  name: "NewPageButton",
  props: Schema.Struct({
    locale: LocaleSchema,
    maybeParentId: Schema.Option(PageId),
    label: Schema.String,
    variant: Schema.Literals(["Primary", "Secondary", "Ghost"]),
    align: Schema.Literals(["Start", "Center", "End"]),
  }),
  model: Schema.Struct({ creation: PageCreation }),
  message: NewPageButtonMessage,
}).make({
  init: () => ({ creation: PageCreation.Idle() }),
  update: {
    ClickedCreate: ($, { title }) =>
      PageCreation.guards.Creating($.model.creation)
        ? $.model
        : $.evolve({ creation: PageCreation.Creating() }).run(
            CreatePage.make({ title, parentId: $.props.maybeParentId }),
          ),
    SucceededCreatePage: ($, { page }) =>
      $.run(AppNavigation.Page.push({ params: { pageId: page.id } }).pipe(Command.asNoop)),
    FailedCreatePage: ($, { problem }) => $.evolve({ creation: PageCreation.Failed({ problem }) }),
  },
  view: (h, model) => {
    const i18n = i18nFor(h.props.locale);
    const create = NewPageButtonMessage.ClickedCreate({ title: i18n._(untitled) });
    const isCreating = PageCreation.guards.Creating(model.creation);

    return ActionWithNotice(h, {
      align: h.props.align,
      action: Button(h, {
        label: isCreating ? i18n._(copy.creating) : h.props.label,
        variant: h.props.variant,
        onPress: create,
        isDisabled: isCreating,
        maybeIcon: Option.some("plus"),
        isWide: false,
      }).attr("aria-busy", isCreating ? "true" : "false"),
      notice: PageCreation.match(model.creation, {
        Idle: () => null,
        Creating: () => null,
        Failed: ({ problem }) =>
          ActionNotice(h, {
            text: translateWith(i18n, copy.failed, { reason: i18n._(problemCopy[problem]) }),
            tone: "Problem",
            actionLabel: i18n._(copy.retry),
            onAction: create,
          }),
      }),
    });
  },
});

export const NewPageButton = NewPageButtonNoDeps.pipe(
  Component.provide(CreatePage.layer.pipe(Layer.provide(CawApi.layer))),
);
