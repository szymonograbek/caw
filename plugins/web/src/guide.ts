import type { GuidePage } from "@gloaming/caw-plugin-sdk/plugin";

export const webGuide: GuidePage = {
  topic: "web",
  summary: "The web Channel: one continuous chat per Agent over a local HTTP API",
  body: `The web Channel serves a JSON API on 127.0.0.1 for a custom UI. Each Agent has exactly one web chat: an inline Conversation whose external id is the Agent's id, so it never opens threads. Write Markdown there.

\`caw web\` prints the API's URL and its bearer token. Every request needs \`Authorization: Bearer <token>\`; without it the answer is 401. The token is generated on first start and kept by the plugin. The port comes from the plugin's \`port\` setting (\`caw plugin set web port=8787\`); 0, the default, picks a free port at each start.

Endpoints:
- GET /agents lists Agents as [{id, name}].
- POST /agents {name, purpose?} adds an Agent, as \`caw agent add\` does, and opens its web chat.
- GET /agents/<id>/messages?after=<seq>&limit=<n> reads stored messages after seq, oldest first. Each has id, agentId, seq, role (person or agent), text and at.
- POST /agents/<id>/messages {text} posts as the person (the plugin's \`person\` setting, default "you").
- POST /agents/<id>/new starts a new Session; POST /agents/<id>/stop interrupts the Turn. Both answer {text}.
- GET /agents/<id>/stream is a Server-Sent Events stream of Message, Typing ({active}) and ToolCall ({id, name, input}) events.`,
};
