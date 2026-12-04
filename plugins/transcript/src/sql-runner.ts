import type { SQLOutputValue } from "node:sqlite";
import type { AccessAction, AccessRequest, authorize } from "./sql-authorizer.ts";
import type { Cell, SqlAnswer, SqlRequest } from "./sql-protocol.ts";

/**
 * The query process's main. It runs as source text in its own Bun process
 * (see `runnerSource`), so it uses only its argument and built-ins. In order:
 * a read-only, defensive connection with tight limits; one read transaction,
 * so the schema cannot change and nothing is prepared again later without the
 * authorizer; the temp views; `query_only`; the authorizer; then the agent's
 * one statement, read until a cap. It writes one answer to stdout.
 *
 * The statement runs in a Worker running this same script, because a
 * stepping SQLite blocks its thread. The main thread keeps its own deadline
 * and exits when the daemon that started it is gone, so a daemon that crashes
 * mid-query never leaves a process spinning and holding a read transaction.
 */
const runSqlChild = (decide: typeof authorize): void => {
  const sqlite = process.getBuiltinModule("node:sqlite");
  const fs = process.getBuiltinModule("node:fs");
  const threads = process.getBuiltinModule("node:worker_threads");

  const run = (request: SqlRequest): SqlAnswer => {
    let denied: string | null = null;

    // oxlint-disable-next-line automation/no-try-catch -- SAFETY: node:sqlite throws; this is the one place the query process turns a failure into its answer.
    try {
      const db = new sqlite.DatabaseSync(request.dbPath, {
        readOnly: true,
        defensive: true,
        timeout: 1000,
        limits: {
          length: 1_000_000,
          sqlLength: 20_000,
          exprDepth: 50,
          compoundSelect: 20,
          functionArg: 16,
          attach: 0,
          likePatternLength: 100,
          variableNumber: 50,
        },
      });

      db.exec("PRAGMA trusted_schema = OFF");
      db.exec("BEGIN");
      db.prepare("SELECT 1 FROM main.plugin_transcript_entries LIMIT 1").get();

      for (const statement of request.setup) {
        db.exec(statement);
      }

      db.function("excerpt", { deterministic: true }, (text, term) => {
        const body = String(text);
        const found = body.toLowerCase().indexOf(String(term).toLowerCase());

        if (found < 0) {
          return body.slice(0, 200);
        }

        const start = Math.max(0, found - 80);
        const end = found + 120;
        const before = start > 0 ? "…" : "";
        const after = end < body.length ? "…" : "";

        return `${before}${body.slice(start, end)}${after}`;
      });

      const realNames = new Set(
        db
          .prepare("SELECT name FROM sqlite_master UNION SELECT name FROM sqlite_temp_master")
          .all()
          .map((row) => String(row["name"])),
      );

      db.exec("PRAGMA query_only = ON");

      const actions = new Map<number, AccessAction>([
        [sqlite.constants.SQLITE_SELECT, "select"],
        [sqlite.constants.SQLITE_RECURSIVE, "recursive"],
        [sqlite.constants.SQLITE_READ, "read"],
        [sqlite.constants.SQLITE_FUNCTION, "function"],
      ]);

      // A Bun without setAuthorizer throws here, before the agent's SQL is prepared: it fails closed.
      db.setAuthorizer((code, first, second, _database, via) => {
        const access: AccessRequest = {
          action: actions.get(code) ?? "other",
          table: first,
          detail: second,
          via,
        };

        const decision = decide(request.policy, realNames, access);

        if (decision.allowed) {
          return sqlite.constants.SQLITE_OK;
        }

        denied ??= decision.what;

        return sqlite.constants.SQLITE_DENY;
      });

      const statement = db.prepare(request.sql);

      const tail = request.sql
        .slice(statement.sourceSQL.length)
        .replaceAll(/\/\*[\s\S]*?\*\/|--[^\n]*/g, "")
        .trim()
        .replace(/^;$/, "");

      if (tail !== "") {
        return { outcome: "failed", message: "Run one statement per call." };
      }

      // FTS5 runs statements of its own while stepping; the agent's is compiled already.
      db.setAuthorizer(null);
      statement.setReturnArrays(true);

      const cell = (value: SQLOutputValue): Cell => {
        if (value === null) {
          return null;
        }

        if (value instanceof Uint8Array) {
          return `<blob ${value.length} bytes>`;
        }

        const text = String(value);

        // Only text equals its own String(); numbers stay numbers.
        if (value !== text) {
          return Number(value);
        }

        return text.length > request.maxCell
          ? `${text.slice(0, request.maxCell)}…[+${text.length - request.maxCell} chars]`
          : text;
      };

      const rows: Array<ReadonlyArray<Cell>> = [];
      let chars = 0;
      let stop: "end" | "rows" | "chars" = "end";

      for (const row of statement.iterate()) {
        if (rows.length === request.maxRows) {
          stop = "rows";
          break;
        }

        if (chars > request.maxChars) {
          stop = "chars";
          break;
        }

        const cells = Object.values(row).map(cell);

        rows.push(cells);
        chars += cells.reduce<number>((sum, value) => sum + String(value).length + 3, 2);
      }

      const columns = statement.columns().map((column) => column.name);

      return { outcome: "rows", columns, rows, stop };
    } catch (error) {
      // `denied` is set only while the agent's statement is prepared, which a denial makes throw.
      if (denied !== null) {
        return { outcome: "denied", what: denied };
      }

      return { outcome: "failed", message: error instanceof Error ? error.message : String(error) };
    }
  };

  if (!threads.isMainThread) {
    // oxlint-disable-next-line typescript/no-unsafe-argument -- SAFETY: the main thread passes the SqlRequest it read.
    threads.parentPort?.postMessage(run(threads.workerData));

    return;
  }

  // oxlint-disable-next-line automation/no-global-json, typescript/no-unsafe-assignment -- SAFETY: the daemon writes this from a typed SqlRequest.
  const request: SqlRequest = JSON.parse(fs.readFileSync(0, "utf8"));
  const daemon = process.ppid;

  // process.exit ends the Worker too, even in the middle of a step.
  setTimeout(() => process.exit(1), request.deadlineMs);
  setInterval(() => {
    if (process.ppid !== daemon) {
      process.exit(1);
    }
  }, 100);

  const worker = new threads.Worker(process.argv[1] ?? "", { workerData: request });

  const finish = (value: SqlAnswer) =>
    // oxlint-disable-next-line automation/no-global-json -- SAFETY: the query process has no Schema; the daemon decodes this with one.
    process.stdout.write(JSON.stringify(value), () => {
      void worker.terminate();
      process.exit(0);
    });

  worker.on("message", finish);
  worker.on("error", (error: Error) => finish({ outcome: "failed", message: error.message }));
};

/** The query process's script: `runSqlChild`, given `authorize`, as one self-contained source text. */
export const runnerSource = (decide: typeof authorize): string =>
  `(${runSqlChild.toString()})(${decide.toString()});\n`;
