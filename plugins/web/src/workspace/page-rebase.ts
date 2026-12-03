/**
 * The one change from `original` to `changed`: at `start`, `deleted` became
 * `inserted`. `before` and `after` are the text of `original` around it.
 */
interface Splice {
  readonly start: number;
  readonly deleted: string;
  readonly inserted: string;
  readonly before: string;
  readonly after: string;
}

/** The smallest single splice that turns `original` into `changed`, from their common prefix and suffix. */
const spliceOf = (original: string, changed: string): Splice => {
  const shorter = Math.min(original.length, changed.length);
  let prefix = 0;

  while (prefix < shorter && original[prefix] === changed[prefix]) {
    prefix += 1;
  }

  let suffix = 0;

  while (
    suffix < shorter - prefix &&
    original[original.length - 1 - suffix] === changed[changed.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  return {
    start: prefix,
    deleted: original.slice(prefix, original.length - suffix),
    inserted: changed.slice(prefix, changed.length - suffix),
    before: original.slice(0, prefix),
    after: original.slice(original.length - suffix),
  };
};

/** How much text around the splice to match, growing until it names one place. */
const contextSizes = [16, 64, 256, 1024];

/**
 * Where the splice's `deleted` text could sit in `current`, judged by `size`
 * characters of context. Context that reaches the start of the original must
 * match at the start of `current`. The text before the splice picks the
 * candidates; the text after it only breaks a tie, so an Agent's writing after
 * the person's edit, such as an appended section, never hides the place.
 */
const placesOf = (current: string, splice: Splice, size: number): ReadonlyArray<number> => {
  const leading = splice.before.slice(Math.max(0, splice.before.length - size));
  const needle = leading + splice.deleted;

  if (leading.length === splice.before.length) {
    return current.startsWith(needle) ? [leading.length] : [];
  }

  const places: Array<number> = [];

  for (let at = current.indexOf(needle); at !== -1; at = current.indexOf(needle, at + 1)) {
    places.push(at + leading.length);
  }

  if (places.length <= 1) {
    return places;
  }

  const trailing = splice.after.slice(0, size);

  return places.filter((place) => current.startsWith(trailing, place + splice.deleted.length));
};

/** The one place the splice fits in `current`, if its context names exactly one. */
const placeOf = (current: string, splice: Splice): number | undefined => {
  const largest = Math.max(splice.before.length, splice.after.length);
  const sizes = [...contextSizes.filter((size) => size < largest), largest];

  for (const size of sizes) {
    const places = placesOf(current, splice, size);

    if (places.length === 0) {
      return undefined;
    }

    if (places.length === 1) {
      return places[0];
    }
  }

  return undefined;
};

/** Appends `inserted` on a line of its own. */
const appendAtEnd = (current: string, inserted: string): string => {
  if (inserted.length === 0) {
    return current;
  }

  const separator = current.length === 0 || current.endsWith("\n") ? "" : "\n";

  return `${current}${separator}${inserted}`;
};

/**
 * Applies the person's edit on top of the newest Page. The person changed
 * `base` into `text`, while the file may have changed to `current` since,
 * usually because an Agent wrote to it. The person's edit is the one splice
 * between `base` and `text`. It goes where its surrounding text in `base` is
 * found once in `current`; when no single place fits, the person's inserted
 * text is appended at the end, so neither the person's words nor the Agent's
 * are lost. An edit the Page already holds changes nothing, so sending one
 * twice is safe.
 */
export const rebase = ({
  base,
  text,
  current,
}: {
  readonly base: string;
  readonly text: string;
  readonly current: string;
}): string => {
  // The Page already holds the person's text, as when a save sent while the tab closed repeats
  // one that already landed: applying the edit again would insert its words a second time.
  if (current === base || current === text) {
    return text;
  }

  const splice = spliceOf(base, text);
  const place = placeOf(current, splice);

  if (place === undefined) {
    return appendAtEnd(current, splice.inserted);
  }

  return current.slice(0, place) + splice.inserted + current.slice(place + splice.deleted.length);
};

/**
 * The lines of `after` that differ from `before`: the changed region between
 * their common prefix and suffix, widened to whole lines. Empty when nothing
 * changed.
 */
export const changedLines = (before: string, after: string): string => {
  const splice = spliceOf(before, after);

  if (splice.inserted.length === 0 && splice.deleted.length === 0) {
    return "";
  }

  const end = splice.start + splice.inserted.length;
  const lineStart = after.lastIndexOf("\n", splice.start - 1) + 1;
  // Inserted text that ends with a newline ends its line: the next line is not part of it.
  const lineEnd = splice.inserted.endsWith("\n") ? end - 1 : after.indexOf("\n", end);

  return after.slice(splice.start === 0 ? 0 : lineStart, lineEnd === -1 ? after.length : lineEnd);
};
