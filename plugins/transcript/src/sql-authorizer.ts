import { Schema } from "effect";
import { viewNames } from "./sql-views.ts";

/**
 * What an agent's statement may touch, decided once per action while SQLite
 * prepares it. `authorize` is shipped to the query process as source text, so
 * its body uses only its arguments and built-ins: no imports, no module constants.
 */

/** The authorizer actions a SELECT needs; every other action is `other` and denied. */
export type AccessAction = "select" | "recursive" | "read" | "function" | "other";

/** One authorizer callback, its arguments as SQLite passes them. */
export interface AccessRequest {
  readonly action: AccessAction;
  /** The table for `read`. */
  readonly table: string | null;
  /** The column for `read`, the function's name for `function`. */
  readonly detail: string | null;
  /** The innermost view the access happens through, if any. */
  readonly via: string | null;
}

export const AuthorizerPolicy = Schema.Struct({
  /** The views the agent reads, each scoped to its Agent. */
  views: Schema.Array(Schema.String),
  /** Tables read only through one of `views`. */
  viewOnlyTables: Schema.Array(Schema.String),
  /** Tables SQLite itself reads while preparing, which hold no entries. */
  internalTables: Schema.Array(Schema.String),
  /** Lowercase function names that are refused. */
  deniedFunctions: Schema.Array(Schema.String),
  /** A case-insensitive pattern for built-in table-valued functions that show the schema. */
  introspection: Schema.String,
});

export type AuthorizerPolicy = typeof AuthorizerPolicy.Type;

export const transcriptPolicy: AuthorizerPolicy = {
  views: viewNames,
  viewOnlyTables: ["plugin_transcript_entries", "plugin_transcript_fts"],
  internalTables: ["plugin_transcript_fts_config"],
  // Functions that load code or touch files. snippet() and highlight() stay allowed: they read
  // only the matched row's text, and the views hide the FTS table they need as an argument.
  deniedFunctions: ["load_extension", "fts3_tokenizer", "readfile", "writefile", "edit"],
  introspection: "^(pragma_|sqlite_|dbstat|bytecode|tables_used|fts5vocab)",
};

/** `allowed`, or what was refused. */
export type AccessDecision =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly what: string };

/**
 * Whether the agent's statement may do `request`. `realNames` are the
 * database's tables, views and indexes: a read of any other name is a CTE or
 * a subquery, which reads only what it is built from.
 */
export const authorize = (
  policy: AuthorizerPolicy,
  realNames: ReadonlySet<string>,
  request: AccessRequest,
): AccessDecision => {
  const allowed: AccessDecision = { allowed: true };

  if (request.action === "select" || request.action === "recursive") {
    return allowed;
  }

  if (request.action === "function") {
    const name = (request.detail ?? "").toLowerCase();

    return policy.deniedFunctions.includes(name)
      ? { allowed: false, what: `the function ${name}()` }
      : allowed;
  }

  if (request.action === "other") {
    return { allowed: false, what: "a statement other than SELECT" };
  }

  const table = request.table ?? "";

  if (!realNames.has(table)) {
    return new RegExp(policy.introspection, "i").test(table)
      ? { allowed: false, what: table }
      : allowed;
  }

  const throughView = request.via !== null && policy.views.includes(request.via);

  if (
    policy.views.includes(table) ||
    policy.internalTables.includes(table) ||
    (throughView && policy.viewOnlyTables.includes(table))
  ) {
    return allowed;
  }

  return { allowed: false, what: table };
};
