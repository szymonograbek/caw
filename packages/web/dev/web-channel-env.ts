import { Option } from "effect";
import type { WebChannel } from "./api-proxy.ts";

/** The web Channel that `scripts/dev-web.sh` read from `caw web`, when Vite was started through it. */
export const webChannelFromEnv = (): Option.Option<WebChannel> => {
  const url = process.env["CAW_WEB_URL"];
  const token = process.env["CAW_WEB_TOKEN"];

  if (url === undefined || token === undefined) {
    return Option.none();
  }

  return Option.some({ url, token });
};
