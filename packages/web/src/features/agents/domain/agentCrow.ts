import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Array, Option } from "effect";
import type { CrowGround } from "#components/Crow";
import { crowGrounds } from "#components/Crow";

const fnvOffset = 0x811c9dc5;
const fnvPrime = 0x01000193;

const fnv1a = (text: string): number => {
  let hash = fnvOffset;

  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), fnvPrime) >>> 0;
  }

  return hash;
};

/**
 * An Agent's crow stands on the ground its id hashes to, so it keeps its colour
 * however many Agents come and go. Changing the hash or the order of
 * `crowGrounds` recolours every Agent the person already knows.
 */
export const agentCrowGround = (agentId: AgentId): CrowGround =>
  Array.get(crowGrounds, fnv1a(agentId) % crowGrounds.length).pipe(
    Option.getOrElse((): CrowGround => "Crimson"),
  );
