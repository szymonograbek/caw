import { newPageContent } from "@caw/plugin-web/page";
import { msg } from "@lingui/core/macro";

/** The title a Page gets when the person creates it with one click. */
export const untitled = msg`Untitled`;

/**
 * Whether nobody has named or written on a Page since the person created it with one click:
 * its content is still exactly what the server wrote for `untitledTitle`.
 */
export const isUntouched = (content: string, untitledTitle: string): boolean =>
  content === newPageContent(untitledTitle);
