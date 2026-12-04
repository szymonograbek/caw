import { describe, expect, it } from "@effect/vitest";
import type { AccessRequest } from "./sql-authorizer.ts";
import { authorize, transcriptPolicy } from "./sql-authorizer.ts";

const realNames = new Set([
  "entries",
  "entries_fts",
  "plugin_transcript_entries",
  "plugin_transcript_fts",
  "plugin_transcript_fts_data",
  "plugin_transcript_fts_config",
  "plugin_kv",
]);

const decide = (request: Partial<AccessRequest> & Pick<AccessRequest, "action">) =>
  authorize(transcriptPolicy, realNames, { table: null, detail: null, via: null, ...request });

const allowed = { allowed: true };
const denied = (what: string) => ({ allowed: false, what });

describe("authorize", () => {
  it("allows SELECT, recursion and reads of the two views", () => {
    expect(decide({ action: "select" })).toEqual(allowed);
    expect(decide({ action: "recursive" })).toEqual(allowed);
    expect(decide({ action: "read", table: "entries", detail: "seq" })).toEqual(allowed);
    expect(decide({ action: "read", table: "entries_fts", detail: "rank" })).toEqual(allowed);
  });

  it("allows the base tables only through a view", () => {
    for (const table of ["plugin_transcript_entries", "plugin_transcript_fts"]) {
      expect(decide({ action: "read", table, via: "entries_fts" })).toEqual(allowed);
      expect(decide({ action: "read", table, via: null })).toEqual(denied(table));
      expect(decide({ action: "read", table, via: "some_view" })).toEqual(denied(table));
    }

    expect(decide({ action: "read", table: "plugin_transcript_entries", via: "entries" })).toEqual(
      allowed,
    );
  });

  it("refuses other tables, the FTS shadow tables and schema functions", () => {
    expect(decide({ action: "read", table: "plugin_kv", via: "entries" })).toEqual(
      denied("plugin_kv"),
    );
    expect(decide({ action: "read", table: "plugin_transcript_fts_data" })).toEqual(
      denied("plugin_transcript_fts_data"),
    );
    expect(decide({ action: "read", table: "plugin_transcript_fts_config" })).toEqual(allowed);
    expect(decide({ action: "read", table: "sqlite_master" })).toEqual(denied("sqlite_master"));
    expect(decide({ action: "read", table: "PRAGMA_table_info" })).toEqual(
      denied("PRAGMA_table_info"),
    );
    expect(decide({ action: "read", table: "recent" })).toEqual(allowed);
  });

  it("refuses functions that load code or touch files, and every other statement", () => {
    expect(decide({ action: "function", detail: "LOAD_EXTENSION" })).toEqual(
      denied("the function load_extension()"),
    );
    expect(decide({ action: "function", detail: "writefile" })).toEqual(
      denied("the function writefile()"),
    );
    expect(decide({ action: "function", detail: "snippet" })).toEqual(allowed);
    expect(decide({ action: "function", detail: "excerpt" })).toEqual(allowed);
    expect(decide({ action: "other", table: "plugin_kv" })).toEqual(
      denied("a statement other than SELECT"),
    );
  });
});
