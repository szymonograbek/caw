import { Data } from "effect";

/** Where the answer to a GET outside `/api` comes from in the web client's build. */
export type ClientLookup = Data.TaggedEnum<{
  /** A file Vite wrote under `assets/`, named after its content hash; missing means 404. */
  Asset: { readonly path: string };
  /** A file in the build's root, such as `icon.svg`, or else a client route. */
  FileOrRoute: { readonly path: string };
  /** A client route, such as `/` or `/pages/trip`: `index.html`, whose script reads the URL. */
  Route: {};
}>;

export const ClientLookup = Data.taggedEnum<ClientLookup>();

/** A name Vite gives a file or folder. A leading dot is refused, so `..` and hidden files never match. */
const segmentPattern = /^[\w-][\w.-]*$/;

/**
 * Reads a request's path and query, such as `/assets/index-abc.js?v=1`, as a
 * place in the build. Only plain file names can name a file, so no request
 * reaches outside the build's folder.
 */
export const clientLookup = (url: string): ClientLookup => {
  const path = url.replace(/[?#].*$/s, "").replace(/^\/+/, "");
  const segments = path.split("/");

  if (!segments.every((segment) => segmentPattern.test(segment))) {
    return ClientLookup.Route();
  }

  return segments.length > 1 && segments[0] === "assets"
    ? ClientLookup.Asset({ path })
    : ClientLookup.FileOrRoute({ path });
};
