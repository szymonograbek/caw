import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Array, Option } from "effect";
import type { AvatarItem } from "../../ui/avatar.ts";
import type { CrowGround } from "../../ui/crow.ts";

/** The ground of an Agent's crow, as the sidebar shows it. */
export type AgentGround = Readonly<{ agentId: AgentId; ground: CrowGround }>;

/** An Agent's avatar, named by `label`, on the ground the sidebar shows it with. */
export const agentAvatarItem = (
  agentId: AgentId,
  label: string,
  grounds: ReadonlyArray<AgentGround>,
): AvatarItem => ({
  id: agentId,
  label,
  ground: Array.findFirst(grounds, (entry) => entry.agentId === agentId).pipe(
    Option.map((entry) => entry.ground),
    Option.getOrElse((): CrowGround => "Crimson"),
  ),
});
