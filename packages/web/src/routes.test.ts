import { PageId } from "@caw/plugin-web/page";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";
import { isPrefixedLocale, localeBase, localeOfPath, LocaleSchema } from "./i18n/localePrefix.ts";
import { sourceLocale } from "./i18n/locales.ts";
import { AppRoute } from "./routes.ts";
import { draftKey } from "./testing/fixtures.ts";

const routeOf = (path: string) =>
  Option.getOrElse(AppRoute.parse(path), () => assert.fail(`no route for ${path}`));

describe("routes", () => {
  it("an Agent's chat prints to its path and parses back to the same route", () => {
    const agentId = AgentId.make("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a");
    const route = AppRoute.Agent({ params: { agentId } });
    const path = AppRoute.print(route);

    assert.strictEqual(path, "/agents/0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a");
    assert.deepStrictEqual(routeOf(path), route);
  });

  it("home prints to / and parses back", () => {
    assert.strictEqual(AppRoute.Home.href(), "/");
    assert.strictEqual(routeOf("/")._tag, "Home");
  });

  it("a Page prints to its slug under /pages and parses back, beside the Pages index", () => {
    const pageId = PageId.make("homelab-pc-research");

    assert.strictEqual(AppRoute.Page.href({ params: { pageId } }), "/pages/homelab-pc-research");
    assert.deepStrictEqual(
      routeOf("/pages/homelab-pc-research"),
      AppRoute.Page({ params: { pageId } }),
    );
    assert.strictEqual(AppRoute.Pages.href(), "/pages");
    assert.strictEqual(routeOf("/pages")._tag, "Pages");
  });

  it("a new Page's draft has its own address, before any Page's, with the Page it goes under", () => {
    const parent = PageId.make("homelab");

    assert.strictEqual(AppRoute.NewPage.href({ search: {} }), "/pages/new");
    assert.strictEqual(AppRoute.NewPage.href({ search: { parent } }), "/pages/new?parent=homelab");
    assert.deepStrictEqual(routeOf("/pages/new"), AppRoute.NewPage({ search: {} }));
    assert.deepStrictEqual(
      routeOf("/pages/new?parent=homelab"),
      AppRoute.NewPage({ search: { parent } }),
    );
    assert.deepStrictEqual(
      routeOf(`/pages/new?parent=homelab&draft=${draftKey}`),
      AppRoute.NewPage({ search: { parent, draft: draftKey } }),
    );
  });

  it("a path no page matches is NotFound", () => {
    assert.strictEqual(routeOf("/pages/Not%20A%20Slug")._tag, "NotFound");
    assert.strictEqual(routeOf("/agents")._tag, "NotFound");
    assert.strictEqual(routeOf("/en/agents/a")._tag, "NotFound");
  });

  it.prop(
    "every Page prints to a path that parses back to it",
    { pageId: PageId },
    ({ pageId }) => {
      const route = AppRoute.Page({ params: { pageId } });

      assert.deepStrictEqual(routeOf(AppRoute.print(route)), route);
    },
  );
});

describe("the locale prefix", () => {
  it("the source locale has no prefix, so its paths read as the source locale", () => {
    assert.isFalse(isPrefixedLocale(sourceLocale));
    assert.strictEqual(localeOfPath(AppRoute.Pages.href()), sourceLocale);
    assert.strictEqual(localeOfPath("/"), sourceLocale);
  });

  it.prop(
    "a path printed under a locale's base reads back as that locale",
    { locale: LocaleSchema, pageId: PageId },
    ({ locale, pageId }) => {
      const path = `${localeBase(locale)}${AppRoute.Page.href({ params: { pageId } })}`;

      assert.strictEqual(localeOfPath(path), locale);
    },
  );
});
