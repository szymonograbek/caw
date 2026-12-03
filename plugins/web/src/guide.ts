import type { GuidePage } from "@gloaming/caw-plugin-sdk/plugin";
import { dashboardExample, dashboardLibrary } from "./dashboard/dashboard-library.ts";

export const webGuide: GuidePage = {
  topic: "web",
  summary: "The web Channel: one continuous chat per Agent over a local HTTP API",
  body: `The web Channel serves a JSON API on 127.0.0.1 for a custom UI, every endpoint under /api. Each Agent has exactly one web chat: an inline Conversation whose external id is the Agent's id, so it never opens threads. Write Markdown there.

\`caw web\` prints the API's URL and its bearer token. Every API request needs \`Authorization: Bearer <token>\`; without it the answer is 401. A request whose Host is not caw.localhost, localhost or 127.0.0.1 gets 403. The token is generated on first start and kept by the plugin. The port is 2290, or the plugin's \`port\` setting when set (\`caw plugin set web port=8787\`, 0 for a free port at each start). The web app is at the \`app\` address \`caw web\` prints, http://caw.localhost:<port>.

Endpoints:
- GET /api/agents lists Agents as [{id, name, description}]; description is one line, or null when the Agent has none.
- POST /api/agents {name, purpose?, description?} adds an Agent, as \`caw agent add\` does, and opens its web chat. It answers with the Agent as {id, name, description}.
- GET /api/agents/<id>/messages?after=<seq>&limit=<n> reads stored messages after seq, oldest first. Each has id, agentId, seq, role (person or agent), text and at.
- POST /api/agents/<id>/messages {text} posts as the person (the plugin's \`person\` setting, default "you").
- POST /api/agents/<id>/new starts a new Session; POST /api/agents/<id>/stop interrupts the Turn. Both answer {text}.
- GET /api/agents/<id>/stream is a Server-Sent Events stream of Message, Typing ({active}) and ToolCall ({id, name, input}) events.

The workspace (\`caw guide pages\`, \`caw guide dashboard\`):
- GET /api/main is the Main Agent as {id, name, description}, created on first use. Its web chat is the Home page's chat.
- GET /api/dashboard is the Dashboard as a tree: {_tag: "Empty"}, {_tag: "Ready", dashboard, problems} or {_tag: "Invalid", problems}.
- GET /api/pages lists Pages as [{id, title, parentId, work}], parents before their subpages. work is Idle, Reading (the Main Agent is reviewing it) or Working ({agentId, agentName}).
- POST /api/pages {title, parentId} adds a Page and answers it with its content.
- GET /api/pages/<id> reads one Page, with present: the Agents on it now as [{agentId, agentName}], in arrival order; PUT /api/pages/<id> {base, text} saves the person's edit, where base is the content the edit started from. When an Agent changed the Page since, the edit is applied on top of the Agent's text, and the answer is the merged Page. Each PUT restarts the Page's review timer.
- GET /api/pages/<id>/comments lists the Page's comment threads, oldest first: {id, pageId, anchor {quote, prefix, suffix}, comments [{id, author, text, at}], status (Open or Resolved {at}), work (Idle or Replying {agentId, agentName})}.
- POST /api/pages/<id>/comments {anchor, text} opens a thread as the person (201); an Agent answers it in the background (\`caw guide pages\`).
- POST /api/comments/<thread-id>/replies {text} replies as the person and reopens a resolved thread. POST /api/comments/<thread-id>/resolve and /reopen set its status.
- GET /api/workspace/stream is a Server-Sent Events stream of ChangedPages, ChangedPage ({pageId}), ChangedWork ({pageId, work}), ChangedComments ({pageId}), ChangedPresence ({pageId, present}), ChangedDashboard and ChangedAgents events.`,
};

export const pagesGuide: GuidePage = {
  topic: "pages",
  summary:
    "Pages: where results the person comes back to live, such as tracked offers, comparisons and logs; creating, writing and commenting on them; Page review",
  body: `A Page is a Markdown file the person writes in the web app and Agents write on with their own file tools. Each Page has an id, its slug, unique across all Pages. Its title is its first \`# \` heading.

On disk, under the web plugin's data directory, \`pages/<id>.md\` is a top-level Page, and a subpage lives in the folder named after its parent's id, next to the parent's file: \`pages/homelab.md\`, \`pages/homelab/gpu.md\`.

  caw page list
      Lists Pages: id, title, parent and who works on it.
  caw page add "<title>" [--parent <page-id>]
      Creates a Page, or a subpage under --parent, and prints its id and file.
  caw page path <page-id>
      Prints the Page's file. Edit that file to write on the Page.
  caw page assign <page-id> --agent <id> [--brief <text>]
      Hands the Page to an Agent, which works on it in a Background Turn.
      Returns at once. Fails while another Agent works on the Page.
  caw page comment list <page-id>
      Lists the Page's comment threads: id, status, the quoted passage and
      every comment.
  caw page comment add <page-id> --quote "<exact text on the Page>" "<text>"
      Starts a thread on a passage, as your Agent, to ask the person about it.
  caw page comment assign <thread-id> --agent <id>
      Hands a thread to another Agent, which answers it in a Background Turn.

Creating Pages: when results are something the person will come back to, such as tracked offers, a comparison or a log, keep them on a Page of their own rather than only in chat. While you work on a Page, create the new one under it with --parent. For tracking that repeats, such as offers checked every day, also add a Schedule whose prompt says what to check and which Page to update (\`caw schedule add --cron "<expr>" --prompt "<text>"\`, see \`caw guide schedule\`). In a background task, pass --conversation with your web chat's id, which the task's prompt gives you.

Writing on a Page:
- The person's text is theirs. Never delete, reword or move it.
- Add your results below the text that asked for them, or in sections you own, and update only sections you wrote.
- Read the file right before each edit. The person may be typing in it: when an edit fails because the file changed, read it again and redo the edit.

Comments: the person selects text on a Page and comments on it. When the person opens a thread or replies, an Agent answers in a background task: the Agent the comment mentions by handle, else the last Agent that wrote in the thread, else the Page's Agent (the one that created the Page or last worked on it), else the Main Agent. Its final reply is posted as its comment, so the reply is the answer alone. When a comment asks for a change, make it in the Page file; the rest of the person's text stays theirs. An Agent's own comments start no reply.

Page review: when the person stops typing on a Page for the plugin's reviewDelaySeconds (default 20), Caw reviews what they wrote since the last review. A mention of an Agent's handle, \`@\` and its name in lowercase with words joined by \`-\` (\`@homelab-researcher\`), hands the Page to that Agent. Otherwise the Main Agent decides whether the text asks for work and assigns it to the Agent whose description fits, or creates one with a description first. What an Agent writes is never reviewed.`,
};

const dashboardRules = [
  "Write the whole program to the Dashboard file: it replaces the Dashboard the person sees.",
  "The Dashboard is the person's overview of what matters now, such as open Pages and who works on them, numbers they track and what is next. Keep it short enough to read at a glance.",
  "Link to Pages with PageLink, using ids from `caw page list`.",
  "Run `caw dashboard check` after writing, and fix every problem it prints.",
];

/**
 * The library's prompt, without its "Important Rules" section, whose one
 * generic rule names tables, charts and forms: Caw's library has none of
 * them, and the rule would send the agent after components the parser drops.
 */
const libraryPrompt = dashboardLibrary
  .prompt({
    preamble:
      "The file holds one program in openui-lang, a declarative UI language, and nothing else: no Markdown fences and no prose.",
    examples: [dashboardExample],
    additionalRules: dashboardRules,
  })
  .split("\n")
  .filter((line) => line !== "## Important Rules" && !line.includes("tables for comparisons"))
  .join("\n");

export const dashboardGuide: GuidePage = {
  topic: "dashboard",
  summary: "The Dashboard: the Home page the Main Agent writes in OpenUI Lang",
  body: [
    "The Main Agent owns the Dashboard, the overview on the web app's Home page. It is one file in OpenUI Lang, and `caw dashboard path` prints where. Caw parses it on every change and the web app renders it with its own components. A part that does not parse is dropped, and `caw dashboard check` names it.",
    "",
    libraryPrompt,
  ].join("\n"),
};
