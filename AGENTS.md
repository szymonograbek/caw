# Caw

A minimal daemon that lets trusted people talk to agent Harnesses (Claude Agent SDK first) through Channels (Discord first), with everything beyond the core built as Plugins.

`CLAUDE.md` is a symlink to this file: edit `AGENTS.md`.

## Stack

Bun workspaces: `packages/sdk` (`@gloaming/caw-plugin-sdk`, the only package plugins import), `packages/core` (`@caw/core`), `packages/cli` (`@gloaming/caw`, bin `caw` from `src/main.ts`), `packages/web` (`@caw/web`, the browser client for the web Channel), and `plugins/{discord,claude,memory,scheduler,profiles}` (`@caw/plugin-<name>`). Only `@gloaming/caw` and `@gloaming/caw-plugin-sdk` are meant for npm; `@caw/*` packages stay private. Packages reference each other with `workspace:*`, and each runtime dependency lives only in the package that uses it.

| Package                                           | Version    | Where                                                                              |
| ------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------- |
| Bun (runtime, package manager)                    | 1.4.4      | `packageManager`, `engines`                                                        |
| `effect`                                          | 4.1.4      | every package                                                                      |
| `@effect/platform-bun`                            | 4.1.4      | core, cli                                                                          |
| `@effect/sql-sqlite-bun`                          | 4.1.4      | core                                                                               |
| `@effect/vitest`                                  | 4.1.4      | core, web (dev)                                                                    |
| `drizzle-orm` (`drizzle-orm/effect-sqlite-bun`)   | 1.0.0-rc.5 | core                                                                               |
| `@typeonce/effect-machine`                        | 0.46.0     | core                                                                               |
| `@anthropic-ai/claude-agent-sdk`                  | 0.3.329    | plugins/claude                                                                     |
| `discord.js`                                      | 14.28.1    | plugins/discord                                                                    |
| `foldkit`, `@foldkit/ui`, `@foldkit/devtools`     | 0.171.1    | packages/web                                                                       |
| `@foldkit/vite-plugin`                            | 0.29.1     | packages/web (dev)                                                                 |
| `@foldkit/oxlint-plugin`                          | 0.15.4     | root (dev)                                                                         |
| `@effect/platform-browser`                        | 4.1.4      | packages/web; a peer of `foldkit`                                                  |
| `@stylexjs/stylex`, `@stylexjs/unplugin`          | 0.19.2     | packages/web; `@stylexjs/eslint-plugin` 0.19.2 at root (dev)                       |
| `@lingui/core`, `cli`, `format-po`, `vite-plugin` | 6.12.0     | packages/web; `eslint-plugin-lingui` 0.16.0 at root (dev)                          |
| `marked`                                          | 18.4.0     | packages/web; its lexer only, for agent replies                                    |
| `@milkdown/crepe`, `@milkdown/kit`                | 7.23.1     | packages/web; the Page editor, loaded on first use                                 |
| `@openuidev/lang-core`                            | 1.2.0      | plugins/web; parses the Dashboard. Its telemetry `postinstall` stays blocked       |
| `zod`                                             | 4.6.7      | plugins/web; the props of the Dashboard's OpenUI component library                 |
| `@fontsource-variable/hanken-grotesk`             | 5.3.0      | packages/web; the UI face, `@import`ed by `src/styles.css`                         |
| `vite`                                            | 8.4.1      | packages/web (dev)                                                                 |
| `happy-dom`                                       | 21.0.4     | packages/web (dev)                                                                 |
| `typescript`                                      | 7.0.2      | root (dev)                                                                         |
| `@effect/tsgo`                                    | 0.73.2     | root (dev); supports TS 7.0.2, oxlint 1.91–1.94, oxlint-tsgolint 7.0.2005–7.0.2007 |
| `oxlint`, `@oxlint/plugins`                       | 1.94.0     | root (dev)                                                                         |
| `oxlint-tsgolint`                                 | 7.0.2007   | root (dev)                                                                         |
| `@typeonce/oxlint-plugin-effect-machine`          | 0.46.0     | root (dev)                                                                         |
| `oxfmt`                                           | 0.79.0     | root (dev)                                                                         |
| `knip`                                            | 6.46.1     | root (dev)                                                                         |
| `vitest`                                          | 5.1.1      | root (dev); `@effect/vitest` peers `>=5 <6`                                        |
| `@types/bun`                                      | 1.4.4      | root (dev); follows the Bun runtime                                                |
| `@types/node`                                     | 24.19.2    | root (dev); for `tools/oxlint`, whose tests run on Node 24                         |

Prerelease: `drizzle-orm` 1.0.0-rc.5, pinned exactly. No patched packages beyond the `effect-tsgo patch` that `prepare` applies to `typescript` and `oxlint`. The Claude Agent SDK's peers (`zod`, `@anthropic-ai/sdk`, `@modelcontextprotocol/sdk`) are installed automatically by Bun; declare `zod` in `plugins/claude` once its code imports it.

Deviations from the kickoff guides:

- **Tests run on two runtimes.** `bun run test` runs the `caw` Vitest project under Bun (`bun --bun vitest`) with `pool: "threads"`, because `bun:sqlite` exists only under Bun and Vitest's default `forks` pool crashes there (`child.channel.unref is not a function`). It then runs the `oxlint` project (the vendored lint-rule tests) under Node, because oxlint's `RuleTester` refuses non-Node runtimes. `packages/core/src/sqlite.test.ts` proves Drizzle over `@effect/sql-sqlite-bun` runs in tests.
- **One UI, `packages/web`**, a Foldkit app with StyleX and Lingui, in English only. It has no backend of its own: the Vite dev and preview servers proxy `/api/*` to the running daemon's web Channel and add its bearer token (`packages/web/dev/api-proxy.ts`), so the token never reaches the browser. The proxy forwards only requests with `Sec-Fetch-Site: same-origin` and answers 403 to the rest. `scripts/dev-web.sh` reads the Channel's URL and token from `caw web`. Skipped: TanStack, React, Playwright, the `react` and `jsx-a11y` lint rules, and ai-automation's React and UI-folder rules.
- **Web layout.** The root program is split over `src/{model,message,command,update,view,sidebar-view,subscription}.ts` instead of one `src/main.ts`, which would pass 300 lines. Foldkit's `no-child-message-construction-in-root` rule treats only a top-level `message.ts` or `main.ts` as the root's Message, so the files sit in `src/` itself. Features keep `model.ts`, `message.ts`, `command.ts`, `update.ts` and `view.ts` beside each other. `src/runtime/caw-api.ts` is the one Api service, provided as the application's `resources`.
- **Web tests run under Node** in the `web` Vitest project (happy-dom), outside the `caw` project's Bun run. `vitest/expect-expect` counts Foldkit's `story` and `scene` as assertions.
- **`lingui/no-unlocalized-strings` is off.** It cannot tell copy from StyleX values and attribute strings in `h` builder calls; review copy by hand.
- **`src/styles.css` holds one rule** (`:root { color-scheme: dark light }`) and the `@import` of the UI face. Vite 8 drops an empty stylesheet, and StyleX then has no CSS asset to append to, so the built page would load unstyled.
- **The Page editor imports Crepe's stylesheets**, a framework boundary: `src/ui/page-editor/crepe-theme.css` `@import`s them into the `crepe` cascade layer, which `src/styles.css` declares before StyleX's layers, so StyleX classes override them. The editor's host maps Crepe's `--crepe-*` custom properties to the tokens.
- **View inputs carry the locale, not an `I18n`.** Foldkit refuses functions nested inside `h.submodel` `viewInputs`, so each Submodel view calls `i18nFor(locale)`.
- `effect/encoding` is in `allowedUnstableApis`: the live stream decodes Server-Sent Events with its `Sse` module.
- **No OpenTelemetry.** The spec says logs are structured JSON in `~/.caw/logs/caw.log` with no telemetry, so there is no OTLP exporter and the Observability rules below say so.
- **No backend, Alchemy or cloud**, so no `@alchemy.run/*`. There are no GitHub workflows yet (release-please, CI, PR-title check).
- `@effect/language-service` is in the root Knip `ignoreDependencies`, since `@effect/tsgo` serves the tsconfig plugin under that name. `allowedUnstableApis` lists `@effect/vitest`, `@effect/platform-bun` and `@effect/sql-sqlite-bun`.
- Knip `ignoreDependencies` per package are temporary: the placeholders do not import their package's dependencies yet. Delete each entry once code imports that dependency.
- `@foldkit/devtools` is in the `packages/web` Knip `ignoreDependencies`, since `@foldkit/vite-plugin` imports it by name in dev.
- `docs/spec.md` is excluded from Oxfmt, so the spec keeps its authored table layout.
- `no-sql-type-parameter` is not enabled yet: enable it with the first SQL layer.

## Commands

`bun run verify` (format check, lint, typecheck, `i18n:check`, Knip, tests) must pass before any handoff. The other scripts are in `package.json`. Run `bun run dev:setup` once per checkout: it writes `.env.local` with this checkout's `CAW_HOME` (`.caw-dev/`), and Bun loads `.env.local` automatically. `bun run build` compiles the CLI into `dist/caw`, and `bun run install:global` builds it and copies it to `$CAW_INSTALL_DIR` (default: Bun's global bin). `bun run publish:npm` runs `verify`, then publishes `@gloaming/caw` (the CLI bundled into one script for Bun) and `@gloaming/caw-plugin-sdk` at the versions in their `package.json`; pass `--dry-run` to check them first. `bun run dev:web` starts the web client's Vite dev server against this checkout's running daemon, which needs the `web` plugin enabled; `bun run build:web` builds it and `bun run preview:web` serves the build the same way. Both print their URL. After changing copy, run `bun run i18n:extract`. The compiled binary keeps its modules in Bun's virtual `/$bunfs`, which other processes cannot read: anything a Session's processes need (the `caw` shim, the core skill, Claude Code itself) must come from disk.

## Caw

- Read `docs/spec.md`, `GLOSSARY.md` and `docs/adr/` before changing behavior. Name code, logs and docs with the glossary's terms, and avoid the synonyms it lists under _Avoid_.
- Every state path comes from `CAW_HOME`, never a hardcoded `~/.caw`.

## Definition of done

- Work is done when the `verify` command passes. It covers format, lint, typecheck, dead-code detection, and tests. Run it before every handoff, and paste failures rather than summarizing them.
- When a check fails, fix the code. Do not loosen config, lower severities, or add ignores to make a check pass.
- Suppress a rule only at a genuine boundary, such as untyped third-party code, FFI, or a framework-required shape. Write the suppression on the line itself, scoped to the one rule, with a `SAFETY:` comment explaining why the code is sound.
- If you notice a mistake that could recur, encode the fix as a type, lint rule, or test. Add a prose rule only when the fix can't be automated.

## Types and domain modeling

- Run the compiler and linter in their strictest modes. Avoid `any` and other dynamic escape hatches, unchecked casts, and force-unwraps.
- Parse untrusted input at the boundary: HTTP, storage, URL, environment, files, user input. Turn it into typed domain values there. Core code accepts only parsed values and never re-validates.
- Brand every primitive that carries meaning: IDs, emails, money, slugs, timestamps. A `UserId` cannot be passed where a `PostId` is expected.
- Model alternatives as tagged unions or enums and handle them with exhaustive matching. Make illegal states unrepresentable. For example, `Loading | Loaded(data) | Failed(error)` replaces `isLoading` plus `data?` plus `error?`.
- Errors are typed values that appear in signatures. Expected failures, such as not found or invalid input, are typed errors the caller handles. Bugs and broken invariants are defects that crash, and they get logged once at the outer boundary.

## State and side effects

- Model behavior that changes over time as an explicit statechart: finite states that nest, events named after domain actions, and transitions that are synchronous and deterministic. States that share data or transitions sit under one parent state, which owns them once. Async work belongs to the state that needs it. The work starts when the machine enters that state and is cancelled when it leaves.
- Global mutable state and stateful singletons are not allowed. Inject dependencies through services, layers, protocols, or traits.
- Put I/O, time, randomness, and storage behind injected capabilities, so tests can substitute deterministic fakes.
- Split UI state by whether a reload or a shared link should restore it. The URL holds page state: which page and resource, plus the filters, sort, pagination, and tab that shape it. A state machine holds interaction state: open sheets, dialogs, menus, pickers, drafts, and wizard progress. A view worth linking to, such as one entry's details, gets its own route, not a flag on another page.
- Every checkout runs in isolation, so worktrees can run side by side. Ports, local URLs, databases, state paths, simulators, and dev app IDs come from the checkout's gitignored local config, created by `dev:setup`. Never hardcode them. Dev servers pick free ports at start and print their URLs.

## Observability

- Logs are structured JSON written to `$CAW_HOME/logs/caw.log`. There is no telemetry and no exporter.
- Log with `Effect.log*` and annotate with the IDs that identify the operation. Never put secrets or personal data in logs.
- Configure the logger only at the entry point. Tests write no log files.

## Structure

- Organize by feature: `features/<feature>/{domain,services,machines,components}`. Code that is shared and generic goes in a top-level `ui/` or `shared/`. A feature uses another feature only through that feature's service contract.
- Put one concept in each file and give it a specific name. Files named `utils`, `helpers`, or `misc` are not allowed.
- Write files that read in one pass. Aim for under 200 lines, and split any file that grows past 300 along a real seam. A state machine's states, events, and transitions are one seam and stay together. Move pure data steps to the domain, and give sub-flows their own machine.
- Every module is owned by the feature that uses it. Extend the existing owner before creating a new file, service, or abstraction.

## Tests

- Test behavior through public interfaces: given these inputs or events, expect these outputs, states, or errors. A test should survive any refactor that keeps the behavior.
- Swap dependencies through injection (test layers, fakes). Module mocking is not allowed, and tests must not assert on internal calls.
- Start every bug fix with a test that fails on the bug. When existing tests specify the buggy behavior, rewrite them to the correct behavior first and watch them fail.
- Tests are deterministic. They do not depend on wall-clock time, network, execution order, or shared state.
- Tests are `it.effect`, `it.layer`, and the property forms `it.prop` and `it.effect.prop` from `@effect/vitest`. Never call `Effect.run*` or `ManagedRuntime.make` in a test file.
- Test `update` with Foldkit stories (`foldkit/story`) and views with scenes (`foldkit/scene`, accessible locators such as `role` and `label`). Neither runs Command effects: a test resolves each Command to the Message it returns.
- Generate a property's inputs from the domain schemas (`it.prop("...", { order: Order }, ({ order }) => ...)`), so they cover every value the schema allows and nothing it refuses. Constrain the schema, not the test, when generated values are wrong.
- The Model's invariants (a state it must never reach, data a state always carries) are properties over generated Message sequences folded through `update`, not only the sequences you wrote.

## Stack changes

- This project was kicked off with the `kickoff` skill. Before adding a capability its setup guides cover, such as a backend, infrastructure, a SQL store, or a UI, follow the skill's `extend.md`. If the skill is not installed, clone it with `gh repo clone szymonograbek/skills` into a temporary directory and read `skills/kickoff/extend.md`.

## Dependencies

- Use current releases. Prerelease versions (alpha, beta, rc) are acceptable when they work. Pin them exactly and list them under `## Stack`.
- Check the registry and the library's own docs or source before using an API. Do not rely on memory.

## Commits and releases

- Every commit message follows Conventional Commits: `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`, `ci:`, `perf:`. Mark breaking changes with `!` or a `BREAKING CHANGE:` footer.

## TypeScript stack

The core is Effect v4 on Bun. The web client is Foldkit (Elm-style Model, Message, update and view on Effect) with StyleX, built with Vite. Stateful flows in the daemon use `@typeonce/effect-machine`. SQL is sqlite through Drizzle's `drizzle-orm/effect-sqlite-bun` over `@effect/sql-sqlite-bun`. Tooling is TypeScript 7 with `@effect/tsgo`, Oxlint, Oxfmt, Knip, and Vitest with `@effect/vitest`.

## Effect Best Practices

**IMPORTANT:** Always consult effect-solutions before writing Effect code.

1. Run `effect-solutions list` to see available guides
2. Run `effect-solutions show <topic>...` for relevant patterns (supports multiple topics)
3. Search `~/.local/share/effect-solutions/effect` for real implementations

Topics: quick-start, project-setup, tsconfig, basics, services-and-layers, data-modeling, error-handling, config, testing, cli.

Never guess at Effect patterns - check the guide first.
<!-- effect-solutions:end -->

## Local Effect Source

The Effect v4 repository is cloned to `~/.local/share/effect-solutions/effect` for reference, checked out at the tag of the installed `effect` version.
Use this to explore APIs, find usage examples, and understand implementation
details when the documentation isn't enough.

## Effect

- Business logic lives in `Context.Service` classes. Each one carries a `static readonly layer`, plus a `testLayer` where tests need one. Define methods with `Effect.fn("Service.method")`. Method signatures have no requirements (`R = never`). Dependencies are yielded inside the layer.
- Provide layers once, at an entry point: the server main, the CLI main, or the atom runtime. Store any parameterized layer in a module-level constant so it is memoized.
- Model data with `Schema.Class`, `Schema.TaggedClass`, and `Schema.Union`. Brand primitives with `Schema.brand`. Decode unknown input with Schema at the boundary.
- Define errors with `Schema.TaggedError`. Recover with `catchTag` or `catchTags`. Wrap foreign errors in a `Schema.Defect()` field. Use `orDie` only for failures nothing can recover from.
- Prefer Effect primitives to platform globals:
  - `Clock` or `DateTime` over `Date`
  - `Random` over `Math.random`
  - `HttpClient` over `fetch`
  - Schema JSON over `JSON.*`
  - `Effect.sleep` or `Schedule` over timers
  - `Match` over `switch`
  - `Option` over `null` checks
  - `Ref` or `SubscriptionRef` over mutable variables
  - `Config` over `process.env`
- SQL goes through Drizzle's Effect driver (`drizzle-orm/effect-*`, or `@alchemy.run/drizzle` inside an Alchemy runtime) and one `Database` service. No raw SQL clients and no other ORM. With a domain model, SQL is only a store behind a projection's port, implemented in the server package.
- Spans come from `Effect.fn` names. Add `Effect.withSpan` for meaningful steps inside a method, and `Effect.annotateCurrentSpan` for domain IDs. Log with `Effect.log*` and annotate logs with `Effect.annotateLogs`, never `console`.
- Application code has no `async`/`await`, `new Promise`, or `try`/`catch`. Wrap a foreign Promise API once, inside the service that owns it, with `Effect.tryPromise`.
- Generate seed and fixture data with `Arbitrary.schema` from `effect`, derived from the domain schemas, and sample it with `Arbitrary.sampleEffect` and a fixed `seed`. Where a field must look real (names, emails, addresses), `Arbitrary.map` a generated integer to a `Faker` instance from `@faker-js/faker` seeded with it, so output stays reproducible. Install `@faker-js/faker` as a dev dependency with the first seed. `Arbitrary` is unstable: add it to `allowedUnstableApis` if `@effect/tsgo` reports it. Docs: https://effect.website/docs/v4/schema/arbitrary
- Effect 4.0 stable exports modules such as `effect/http`, `effect/cli`, and `effect/reactivity`. Guides and beta-era code may use other names or `effect/unstable/...` paths. When they disagree with the installed package, the typechecker decides.

## State machines

Use `@typeonce/effect-machine` for any flow with more than one mode, such as load/edit/submit/fail, wizards, auth, or connections. Model each one as a statechart. Read `node_modules/@typeonce/effect-machine/docs/agent-guide.md` before writing a machine, and `effect-atom-react.md` before wiring one into React.

- A flat list of sibling states is the default to push past. Its signs: the same transition (`Cancel`, `Close`, `SignOut`) repeated on several states, the same field copied into several states' data, or a state name that joins two modes (`EditingWhileSaving`). Each sign means a missing parent state.
- Represent modes as states, never as boolean flags. Group states that share data or transitions under a compound parent: `Open { Viewing, Editing, Saving }` owns `document` and `Close` once, instead of three siblings each carrying both. Put data on the lowest state that owns it, and put shared transitions on the lowest common ancestor.
- Use a parallel state only for modes that change independently, such as a connection status beside an editor. Use a history state to return to where the user was, such as resuming a wizard step after a dialog. Use a timer invocation for timeouts and delays.
- Name events after domain actions and outcomes (`Submit`, `Cancel`, `Loaded`), never as setters (`SetLoading`). Event payloads carry only facts the machine cannot already read from its own state.
- Transitions are synchronous and deterministic. They never read the clock or randomness and never call services. Register async work under `effects` in `make`, and run it through `invoke` on the state that owns it.
- Per-owner capabilities, such as navigation or a router, are Effect services provided through the owner's layer. They never go in state data or input, because snapshots must stay encodable.
- Test machines with `MachineTest`: run event traces, then assert on reached states and invariants.

## Foldkit

Every interactive UI is a Foldkit program. Read the vendored `foldkit` skill (`.agents/skills/foldkit/`) before writing one, and https://foldkit.dev/llms.txt (any page as `<url>.md`) for an API it does not cover. Where they disagree with the installed package, the typechecker decides.

- The `Model` is a Schema; `Message` is a `defineMessageUnion`; `update(model, message)` is pure and returns `{ model, commands }`; `view(model, h)` is pure and builds HTML with the `h` builder. Nothing else holds state.
- Messages are facts that happened, verb first in the past tense: `ClickedSave`, `ChangedTitle`, `SucceededLoadEntries`, `FailedLoadEntries`. Never setters (`SetLoading`) and never `NoOp`. A payload carries only what the Model cannot already tell.
- `update` and `view` never read the clock or randomness and never call services. Side effects are Commands (`Command.define` with the Messages they can return), live inputs are Subscriptions derived from the Model, and both get time, randomness and services inside their Effect.
- Services a Command or Subscription needs (the Api client, a storage service) come from the application's `resources` Layer, built once. Commands that need a missing service fail to typecheck.

### The Model is a statechart

- Modes are states, never boolean flags: a Model field is a tagged union (`Loading | Loaded { entries } | Failed { error }`), not `isLoading` plus `entries?` plus `error?`.
- A flat union of sibling states is the default to push past. Its signs: the same Message handled the same way in several states (`ClickedCancel`, `ClickedClose`), the same field copied into several states, or a state name that joins two modes (`EditingWhileSaving`). Each sign means a missing parent: `Open { document, mode: Viewing | Editing | Saving }` owns `document` and its close handling once. Put data on the lowest state that owns it.
- Modes that change independently, such as a connection status beside an editor, are separate fields. Async work belongs to the state that needs it: a Command starts when `update` enters the state, and a Subscription runs while the Model is in it, so leaving the state ends it.
- A part with its own states and Messages (a dialog, a form, a picker) is a Submodel: its own `Model`, `Message`, `update` and `view`, embedded by the parent through a `Got<Name>Message` envelope and `Update.foldChild`. A child talks upward only through its `OutMessage`. Use `@foldkit/ui` Submodels for dialogs, menus, listboxes, comboboxes, tabs and toasts instead of building their keyboard and focus handling.

### Views

- Views only render. Compute view data in plain functions over the Model, so the view maps values to elements. Branch on the Model with `Match` or the union's own `match`.
- There are two kinds of view function:
  - **Primitives** (`src/ui/`) are general-purpose. They import nothing from features, services, the router, or any data or API library. Their arguments describe the UI (`label`, `items: ReadonlyArray<{ id: string; label: string }>`, the Message to send on select), never API response shapes. Only primitives render native interactive elements (`button`, `input`, `a`, ...), through `@foldkit/ui`'s accessible helpers where one exists.
  - **Feature views** (`src/features/<feature>/view.ts`) map one feature's Model to primitives. A feature view that needs new visuals gets them from a new or extended primitive.

## URL state

- Routes are Foldkit route parsers (`Route.literal`, `Route.int`, `Route.schemaSegment` for branded ids, `Route.query(Schema.Struct({ ... }))`), combined into one `defineRouteUnion` with a `NotFound` fallback. One definition parses a URL and builds it: links use the route (`entryRoute({ entryId })`), never a hand-written path.
- Path segments name the page's resource. Query params hold only the filters, sort, page and tab that shape what it shows, each with a default (`Schema.withDecodingDefaultKey`) or optional. A default that needs the clock, such as the current month, stays optional and `update` replaces the URL with the resolved value.
- The URL is the single source of truth for that state. The current route lives in the Model only as parsed from the URL, and changes only through `ChangedUrl`. Navigation is a Command (`Navigation.pushUrl`, `replaceUrl`). `init` receives the first URL and starts the same route Commands `ChangedUrl` does.
- Sheets, dialogs, menus, pickers and wizard steps are states of the page's Model, never query params. Opening one adds no history entry. When a view deserves a link, make it a route (`/entries/:entryId`).
- Browser storage is only for device preferences such as theme, and only behind an Effect service. Ephemeral interaction state, such as an in-progress draft, lives in the Model.

## Copy and locales

- All user-visible text goes through Lingui: `msg` descriptors, translated in views with the active locale's `I18n` (`i18n._(descriptor)`). Never hard-code copy, and never use the global `i18n` instance.
- `update`, Commands and services never produce translated strings. They return domain values or `msg` descriptors, and views translate them.
- Format numbers, currencies and dates with the active locale (`i18n.number`, `i18n.date`, or `Intl` with `i18n.locale`). Never hard-code a locale.
- Locales are listed only in `src/i18n/locales.ts`. The active locale comes from the URL's optional locale segment, and the Model holds it as parsed. After changing copy, run `i18n:extract` and commit `src/locales/`.

## Styling and design system

- StyleX is the only way to style. Views apply it with `h.Class(className(styles.x))`, where `className` is the one helper in `src/ui/` that returns `stylex.props(...).className`. Inline `h.Style`, CSS files with rules, and utility-class frameworks are not allowed.
- Tokens live in `src/ui/tokens.stylex.ts`, defined with `stylex.defineVars`: color, space, size, radius, font, shadow, motion. Colors switch between dark and light with `light-dark()` inside the color tokens, which needs `packages/web/.browserslistrc`. Every raw value lives in a token file, and all other styles reference tokens. A value that changes at runtime is a variant chosen from the Model, never a computed style.
- A primitive takes an extra style argument for layout overrides once a parent needs one.

## Layout

- Do not create barrel files or modules that only re-export. Import from the module that owns the code.
- Put each test beside its module as `*.test.ts`; web `update` tests are `*.story.test.ts` and view tests `*.scene.test.ts`.
- In `packages/web/src/`, primitives live in `ui/`, features in `features/<feature>/`, the route union in `route.ts`, locales in `i18n/` and the PO catalogs in `locales/`.
- When Knip reports unused files, exports, or dependencies, delete them. Ignore an entry only if a framework loads it in a way Knip cannot see.
