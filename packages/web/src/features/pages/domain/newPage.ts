import { msg } from "@lingui/core/macro";
import { String } from "effect";

/** The title a Page gets when the person creates it with one click. */
export const untitled = msg`Untitled`;

const firstHeading = /^# .*$/m;

/**
 * Whether nobody has named or written on a Page since it was created: its title is still
 * `untitledTitle` and nothing follows the heading.
 */
export const isUntouched = (
  page: { readonly title: string; readonly content: string },
  untitledTitle: string,
): boolean =>
  page.title === untitledTitle &&
  String.isEmpty(String.trim(page.content.replace(firstHeading, "")));
