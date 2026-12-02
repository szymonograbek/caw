import type { WebMessage } from "@caw/plugin-web/web-message";
import { Array, Option, Order } from "effect";

const bySeq = Order.mapInput(Order.Number, (message: WebMessage) => message.seq);

/**
 * Adds messages to a transcript, in `seq` order with one copy of each `seq`.
 * The same message can arrive from history, from the live stream and as the
 * answer to posting it, in any order.
 */
export const mergeMessages = (
  transcript: ReadonlyArray<WebMessage>,
  incoming: ReadonlyArray<WebMessage>,
): ReadonlyArray<WebMessage> => {
  const known = new Set(transcript.map((message) => message.seq));

  const fresh = Array.dedupeWith(
    incoming.filter((message) => !known.has(message.seq)),
    (left, right) => left.seq === right.seq,
  );

  return Array.sort([...transcript, ...fresh], bySeq);
};

/** The `seq` of the newest message, or 0 for an empty transcript, as `GET messages?after=` takes it. */
export const lastSeq = (transcript: ReadonlyArray<WebMessage>) =>
  Array.last(transcript).pipe(
    Option.map((message) => message.seq),
    Option.getOrElse(() => 0),
  );
