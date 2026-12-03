import type { AgentSummary } from "@caw/plugin-web/web-agent";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { AvatarItem } from "#components/Avatar";
import { agentCrowGround } from "../../agents/domain/agentCrow.ts";

export const agentAvatar = (
  agents: ReadonlyArray<AgentSummary>,
  agentId: AgentId,
  label: string,
): AvatarItem => ({ id: agentId, label, ground: agentCrowGround(agents, agentId) });
