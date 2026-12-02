import type { IncomingMessage, ServerResponse } from "node:http";
import { Option } from "effect";
import type { Plugin, ProxyOptions } from "vite";

/** Where the running daemon's web Channel listens, as `caw web` prints it. */
export interface WebChannel {
  readonly url: string;
  readonly token: string;
}

/**
 * Only the app's own pages may use the proxy, because it adds the bearer
 * token: a page on another site that reached `/api` would act as the person.
 * Browsers send `Sec-Fetch-Site` on every request and scripts cannot forge it;
 * a request without it (curl, another program) is rejected too.
 */
export const apiRequestVerdict = (secFetchSite: string | ReadonlyArray<string> | undefined) =>
  secFetchSite === "same-origin" ? "Forward" : "Reject";

const apiPrefix = "/api";

const rejectCrossSite = (request: IncomingMessage, response: ServerResponse, next: () => void) => {
  if (apiRequestVerdict(request.headers["sec-fetch-site"]) === "Forward") {
    next();

    return;
  }

  response.statusCode = 403;
  response.end("Forbidden");
};

/**
 * Serves `/api/*` from the web Channel with the bearer token added, so the
 * token never reaches the browser. Vite's host check (`allowedHosts`) refuses
 * DNS-rebound requests before they get here.
 */
export const apiProxy = (channel: WebChannel) =>
  ({
    [apiPrefix]: {
      target: channel.url,
      changeOrigin: true,
      rewrite: (path) => path.slice(apiPrefix.length),
      headers: { authorization: `Bearer ${channel.token}` },
    },
  }) satisfies Record<string, ProxyOptions>;

const missingChannel =
  "CAW_WEB_URL and CAW_WEB_TOKEN are not set. Start the web client with `bun run dev:web`.";

/**
 * Runs the same-origin check ahead of the proxy in both `vite dev` and
 * `vite preview`. Without a web Channel to proxy to, either server stops at
 * start with the command to run instead; loading the config alone, as Knip
 * and Vitest do, does not need one.
 */
export const apiGuard = (maybeChannel: Option.Option<WebChannel>): Plugin => {
  const requireChannel = () => {
    if (Option.isNone(maybeChannel)) {
      throw new Error(missingChannel);
    }
  };

  return {
    name: "caw-api-guard",
    configureServer: (server) => {
      requireChannel();
      server.middlewares.use(apiPrefix, rejectCrossSite);
    },
    configurePreviewServer: (server) => {
      requireChannel();
      server.middlewares.use(apiPrefix, rejectCrossSite);
    },
  };
};
