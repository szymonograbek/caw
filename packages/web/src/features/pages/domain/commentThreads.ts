import type { CommentThread } from "@caw/plugin-web/page-comment";
import { ThreadStatus } from "@caw/plugin-web/page-comment";

const labelQuoteLength = 60;

export const isOpen = (thread: CommentThread): boolean => ThreadStatus.guards.Open(thread.status);

export const shortQuote = (quote: string): string => {
  const characters = Array.from(quote);

  return characters.length <= labelQuoteLength
    ? quote
    : `${characters.slice(0, labelQuoteLength).join("")}…`;
};
