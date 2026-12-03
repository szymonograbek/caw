import { Data, Option } from "effect";

export type RequestAccess = Data.TaggedEnum<{
  /** The request may go on. */
  Granted: {};
  /** The Host is not a loopback name for this server: 403. */
  ForeignHost: {};
  /** An API request with neither the bearer token nor a same-origin page behind it: 401. */
  Unauthenticated: {};
}>;

export const RequestAccess = Data.taggedEnum<RequestAccess>();

/** The names this server answers to, each with any port. */
const loopbackNames = new Set(["caw.localhost", "localhost", "127.0.0.1"]);

const isLoopbackHost = (host: string) => loopbackNames.has(host.toLowerCase().replace(/:\d*$/, ""));

/**
 * Every request must name this server by a loopback name in its Host header.
 * This blocks DNS rebinding: a page on another site that points its own name
 * at 127.0.0.1 still sends that name.
 */
export const hostAccess = (host: Option.Option<string>): RequestAccess =>
  Option.exists(host, isLoopbackHost) ? RequestAccess.Granted() : RequestAccess.ForeignHost();

/** The headers that let a request use the API. */
export interface ApiCredentials {
  readonly authorization: Option.Option<string>;
  readonly secFetchSite: Option.Option<string>;
}

/**
 * An API request needs the bearer token, or must come from a page on this
 * server: browsers then send `Sec-Fetch-Site: same-origin`, and a page's
 * scripts cannot set that header. The web client the daemon serves uses the
 * API this way, so the browser never holds the token.
 */
export const apiAccess = (credentials: ApiCredentials, token: string): RequestAccess => {
  const bearer = Option.contains(credentials.authorization, `Bearer ${token}`);
  const sameOrigin = Option.contains(credentials.secFetchSite, "same-origin");

  return bearer || sameOrigin ? RequestAccess.Granted() : RequestAccess.Unauthenticated();
};
