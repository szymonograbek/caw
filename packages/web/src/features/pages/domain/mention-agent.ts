import type { AgentSummary } from "@caw/plugin-web/web-agent";
import type { MentionAgent } from "../../../ui/page-editor/mentions.ts";

/** An Agent as the Page editor suggests it on `@`. */
export const mentionAgent = (agent: AgentSummary): MentionAgent => ({
  handle: agent.handle,
  name: agent.name,
  description: agent.description,
});
