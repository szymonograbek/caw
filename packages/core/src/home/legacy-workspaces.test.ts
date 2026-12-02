import * as NodePath from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { Agent } from "@gloaming/caw-plugin-sdk/agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Effect, Layer, Option } from "effect";
import { Agents } from "../store/agents.ts";
import { temporaryHome, testCoreLayer } from "../testing/test-daemon.ts";
import { CawHome } from "./caw-home.ts";
import { HostFiles } from "./host-files.ts";
import { moveLegacyWorkspaces } from "./legacy-workspaces.ts";

const daemon = Layer.unwrap(Effect.map(temporaryHome, (home) => testCoreLayer(home)));

const writeFile = (path: string, text: string) =>
  HostFiles.use((files) =>
    Effect.andThen(files.ensureDirectory(NodePath.dirname(path)), files.writeText(path, text)),
  ).pipe(Effect.orDie);

const readFile = (path: string) =>
  HostFiles.use((files) => files.readText(path)).pipe(
    Effect.map(Option.getOrElse(() => "(missing)")),
    Effect.orDie,
  );

const addAgent = (id: string) =>
  Agents.use((agents) =>
    agents.insert(
      new Agent({
        id: AgentId.make(id),
        name: id,
        description: Option.none(),
        profile: Option.none(),
      }),
    ),
  );

describe("moveLegacyWorkspaces", () => {
  it.effect("moves a Conversation's Workspace to its Agent once and never overwrites", () =>
    Effect.gen(function* () {
      const home = yield* CawHome;

      const legacy = (id: string, file: string) =>
        NodePath.join(home.root, "conversations", id, file);

      const moved = (id: string, file: string) =>
        NodePath.join(home.workspace(AgentId.make(id)), file);

      yield* addAgent("old");
      yield* addAgent("both");
      yield* writeFile(legacy("old", "notes.md"), "old notes");
      yield* writeFile(legacy("both", "notes.md"), "legacy copy");
      yield* writeFile(moved("both", "notes.md"), "current copy");

      yield* moveLegacyWorkspaces().pipe(Effect.orDie);

      expect(yield* readFile(moved("old", "notes.md"))).toBe("old notes");
      expect(yield* readFile(legacy("old", "notes.md"))).toBe("(missing)");
      expect(yield* readFile(moved("both", "notes.md"))).toBe("current copy");
      expect(yield* readFile(legacy("both", "notes.md"))).toBe("legacy copy");

      // A second run finds nothing left to move.
      yield* moveLegacyWorkspaces().pipe(Effect.orDie);

      expect(yield* readFile(moved("old", "notes.md"))).toBe("old notes");
      expect(yield* readFile(moved("both", "notes.md"))).toBe("current copy");
      expect(yield* readFile(legacy("both", "notes.md"))).toBe("legacy copy");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
