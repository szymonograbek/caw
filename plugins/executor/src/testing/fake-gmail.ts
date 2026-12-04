import type { Tools } from "./fake-executor.ts";

export const me = "me@example.com";

const meId = "acc_me-1";

const otherId = "acc_other-2";

interface FakeMessage {
  readonly id: string;
  readonly threadId: string;
  readonly from: string;
  readonly subject: string;
  readonly receivedAt: number;
  readonly labelIds: ReadonlyArray<string>;
}

/** A history record: the messages one change added to the inbox. */
interface FakeRecord {
  readonly id: number;
  readonly messageIds: ReadonlyArray<string>;
}

/** Gmail's error for a forgotten `startHistoryId`, as Executor reports it. */
const notFound = () =>
  new Error(
    "The app's API call failed: GET /gmail/v1/users/{userId}/history responded with HTTP 404",
  );

interface ListInput {
  readonly accountId: string;
  readonly input: {
    readonly query: {
      readonly startHistoryId: string;
      readonly maxResults?: number;
      readonly pageToken?: string;
    };
  };
}

/** What `users.history.list` answers. */
interface HistoryPage {
  readonly historyId: string;
  history?: ReadonlyArray<object>;
  nextPageToken?: string;
}

interface GetInput {
  readonly input: {
    readonly path: { readonly id: string };
    readonly query: { readonly format?: string };
  };
}

/**
 * A Gmail mailbox for `me@example.com` behind Executor's Gmail tools, with
 * a second account Executor also knows. History ids grow by 10 per change.
 */
export const makeMailbox = () => {
  const messages = new Map<string, FakeMessage>();
  const records: Array<FakeRecord> = [];
  const formatsRead: Array<string | undefined> = [];
  let historyId = 1000;
  let forgottenBefore = 0;

  /** One record adding `count` new messages to the inbox. */
  const receive = (count = 1) => {
    historyId += 10;

    const added = Array.from({ length: count }, (_, index) => {
      const id = `m${historyId}-${index}`;
      messages.set(id, {
        id,
        threadId: `t${historyId}`,
        from: `Ada <ada${index}@example.com>`,
        subject: `Hello ${id}`,
        receivedAt: Date.UTC(2026, 11, 4, 8, 0, 0) + historyId * 1000,
        labelIds: ["INBOX", "UNREAD", "Label_7"],
      });

      return id;
    });

    records.push({ id: historyId, messageIds: added });

    return added;
  };

  const historyList = ({ input: { query } }: ListInput) => {
    const start = Number(query.startHistoryId);

    if (start < forgottenBefore) {
      return Promise.reject(notFound());
    }

    const after = records.filter((record) => record.id > start);
    const offset = Number(query.pageToken ?? "0");
    const size = query.maxResults ?? 100;
    const page = after.slice(offset, offset + size);

    // Gmail leaves out `history` on an empty page and `nextPageToken` on the last.
    const response: HistoryPage = { historyId: String(historyId) };

    if (page.length > 0) {
      response.history = page.map((record) => ({
        id: String(record.id),
        messagesAdded: record.messageIds.map((id) => ({
          message: { id, threadId: messages.get(id)?.threadId, labelIds: ["INBOX"] },
        })),
      }));
    }

    if (offset + size < after.length) {
      response.nextPageToken = String(offset + size);
    }

    return Promise.resolve(response);
  };

  const messagesGet = ({ input: { path, query } }: GetInput) => {
    formatsRead.push(query.format);
    const message = messages.get(path.id);

    if (message === undefined) {
      return Promise.reject(
        new Error("GET /gmail/v1/users/{userId}/messages/{id} responded with HTTP 404"),
      );
    }

    return Promise.resolve({
      id: message.id,
      threadId: message.threadId,
      labelIds: message.labelIds,
      snippet: `Preview of ${message.id}`,
      internalDate: String(message.receivedAt),
      payload: {
        headers: [
          { name: "From", value: message.from },
          { name: "to", value: me },
          { name: "Subject", value: message.subject },
        ],
      },
    });
  };

  const tools: Tools = {
    search: () =>
      Promise.resolve({
        namespaces: [
          {
            path: "tools.gmail",
            accounts: `gmail: ${otherId} (other@example.com: Personal) | ${meId} (${me}: Work)`,
          },
        ],
      }),
    gmail: {
      api: {
        users: {
          gmailUsersGetProfile: ({ accountId }: { readonly accountId: string }) =>
            Promise.resolve({
              emailAddress: accountId === meId ? me : "other@example.com",
              historyId: String(accountId === meId ? historyId : 5),
            }),
          gmailUsersHistoryList: historyList,
          gmailUsersMessagesGet: messagesGet,
          gmailUsersLabelsList: () =>
            Promise.resolve({
              labels: [
                { id: "INBOX", name: "INBOX" },
                { id: "UNREAD", name: "UNREAD" },
                { id: "Label_7", name: "Clients" },
              ],
            }),
        },
      },
    },
  };

  return {
    tools,
    receive,
    /** The account id Executor gave `me@example.com`. */
    accountId: meId,
    historyId: () => String(historyId),
    /** Gmail drops history older than now, so earlier `historyId`s are stale. */
    forgetHistory: () => {
      forgottenBefore = historyId;
    },
    /** A message removed after it arrived, before it was read. */
    deleteMessage: (id: string) => messages.delete(id),
    /** The `format` of every message read. */
    formatsRead: () => [...formatsRead],
  };
};
