import type { Migration } from "@gloaming/caw-plugin-sdk/plugin";
import { messagesMigration } from "./web-messages-table.ts";
import { commentsMigration } from "./workspace/page-comments-table.ts";

/** The web Plugin's tables, in the order they were added. */
export const webMigrations: ReadonlyArray<Migration> = [messagesMigration, commentsMigration];
