/**
 * Lowercase ASCII words joined by `-`: accents are dropped and every other
 * character separates words. "Homelab Researcher" becomes
 * `homelab-researcher`; text with no letters or digits becomes "".
 */
export const slugOf = (text: string): string =>
  text
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0)
    .join("-");
