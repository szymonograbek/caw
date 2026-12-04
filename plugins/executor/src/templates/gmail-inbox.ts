import type { WatchTemplate } from "../watch-template.ts";

/**
 * Executor JavaScript, run with `params.account` and the previous `state`
 * (`{ accountId, historyId }`, or `null`) in scope.
 *
 * - The first run finds the Executor account id of `params.account` and the
 *   mailbox's current `historyId`, and publishes nothing.
 * - Each later run lists the INBOX messages added after `historyId`, reads
 *   the headers (never the body) of at most 25, and returns one Event per
 *   message keyed `<account>:<messageId>`.
 * - With more than 25 new messages, `historyId` stops after the last record
 *   it took whole, so the next run continues there; Gmail lists records
 *   after `startHistoryId`, not including it.
 * - Gmail forgets old history: a 404 starts again from the current
 *   `historyId`, with a warning, so mail in the gap is skipped.
 */
const source = String.raw`
const limit = 25;
const userId = "me";
const gmail = tools.gmail.api.users;
const account = params.account;
const isNotFound = (error) => /HTTP 404/.test(String(error));

const profileOf = (accountId) =>
  gmail.gmailUsersGetProfile({ accountId, input: { path: { userId } } });

// The api tools take Executor's account id (acc_...), not the address. The
// gmail namespace lists the ids; each one's profile names its address.
const findAccount = async () => {
  const found = await tools.search({ namespace: "gmail", limit: 1 });
  const ids = new Set(JSON.stringify(found.namespaces ?? []).match(/acc_[A-Za-z0-9-]+/g) ?? []);
  for (const accountId of ids) {
    const profile = await profileOf(accountId);
    if (String(profile.emailAddress).toLowerCase() === account.toLowerCase()) {
      return { accountId, historyId: profile.historyId };
    }
  }
  throw new Error("Executor has no Gmail account " + account);
};

const historyAfter = async (accountId, startHistoryId) => {
  const records = [];
  const seen = new Set();
  let latest = startHistoryId;
  let pageToken;
  do {
    const page = await gmail.gmailUsersHistoryList({
      accountId,
      input: {
        path: { userId },
        query: {
          startHistoryId,
          historyTypes: ["messageAdded"],
          labelId: "INBOX",
          maxResults: 100,
          ...(pageToken === undefined ? {} : { pageToken }),
        },
      },
    });
    latest = page.historyId ?? latest;
    for (const record of page.history ?? []) {
      records.push(record);
      for (const added of record.messagesAdded ?? []) seen.add(added.message.id);
    }
    pageToken = page.nextPageToken;
  } while (pageToken !== undefined && seen.size <= limit);
  return { records, latest };
};

// The first messages to publish, and the historyId to continue from.
const takeMessages = (records, latest) => {
  const taken = [];
  for (const record of records) {
    const ids = [...new Set((record.messagesAdded ?? []).map((added) => added.message.id))]
      .filter((id) => !taken.includes(id));
    if (taken.length + ids.length > limit) {
      if (taken.length > 0) return { ids: taken, historyId: records[records.indexOf(record) - 1].id, more: true };
      return { ids: ids.slice(0, limit), historyId: record.id, more: true };
    }
    taken.push(...ids);
  }
  return { ids: taken, historyId: latest, more: false };
};

const headerOf = (message, name) =>
  (message.payload?.headers ?? []).find((header) => header.name.toLowerCase() === name.toLowerCase())
    ?.value ?? "";

const readHeaders = (accountId, id) =>
  gmail
    .gmailUsersMessagesGet({
      accountId,
      input: {
        path: { userId, id },
        query: { format: "metadata", metadataHeaders: ["From", "To", "Subject", "Date"] },
      },
    })
    .catch((error) => (isNotFound(error) ? null : Promise.reject(error)));

const labelNames = async (accountId) => {
  const listed = await gmail.gmailUsersLabelsList({ accountId, input: { path: { userId } } });
  return new Map((listed.labels ?? []).map((label) => [label.id, label.name]));
};

if (state === null) {
  return { events: [], state: await findAccount() };
}

const { accountId } = state;
let history;
try {
  history = await historyAfter(accountId, state.historyId);
} catch (error) {
  if (!isNotFound(error)) throw error;
  const { historyId } = await profileOf(accountId);
  return {
    events: [],
    state: { accountId, historyId },
    warnings: ["Gmail no longer has history " + state.historyId + " of " + account + "; started again from " + historyId],
  };
}

const next = takeMessages(history.records, history.latest);
if (next.ids.length === 0) {
  return { events: [], state: { accountId, historyId: next.historyId } };
}

const [messages, labels] = await Promise.all([
  Promise.all(next.ids.map((id) => readHeaders(accountId, id))),
  labelNames(accountId),
]);

const events = messages
  .filter((message) => message !== null)
  .map((message) => ({
    key: account + ":" + message.id,
    data: {
      account,
      messageId: message.id,
      threadId: message.threadId,
      from: headerOf(message, "From"),
      to: headerOf(message, "To"),
      subject: headerOf(message, "Subject"),
      snippet: message.snippet ?? "",
      date: new Date(Number(message.internalDate)).toISOString(),
      labels: (message.labelIds ?? []).map((id) => labels.get(id) ?? id),
    },
  }));

return {
  events,
  state: { accountId, historyId: next.historyId },
  warnings: next.more ? [account + " has more than " + limit + " new messages; the next run continues"] : [],
};
`;

export const gmailInbox: WatchTemplate = {
  name: "gmail-inbox",
  summary: "Each new email in a Gmail inbox: sender, recipients, subject, snippet, date, labels",
  params: [{ name: "account", summary: "The Gmail address, as connected in Executor" }],
  source,
  fields: [
    { path: "account", summary: "The Gmail address the email arrived at" },
    { path: "messageId", summary: "Gmail's message id" },
    { path: "threadId", summary: "Gmail's thread id" },
    { path: "from", summary: "The From header, such as `Ada <ada@example.com>`" },
    { path: "to", summary: "The To header" },
    { path: "subject", summary: "The Subject header" },
    { path: "snippet", summary: "Gmail's short preview of the body" },
    { path: "date", summary: "When Gmail received it, ISO 8601" },
    { path: "labels", summary: "Label names, such as INBOX, UNREAD or a person's own labels" },
  ],
};
