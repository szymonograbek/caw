import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { AvatarItem } from "#components/Avatar";
import { agentCrowGround } from "../../agents/domain/agentCrow.ts";

export const agentAvatar = (agentId: AgentId, label: string): AvatarItem => ({
  id: agentId,
  label,
  ground: agentCrowGround(agentId),
});
