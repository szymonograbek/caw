import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Schema } from "effect";
import { Head } from "effect/ui";
import { Html } from "effect/ui/html";
import { CrowGround } from "#components/Crow";
import { Chat } from "../../features/chat/components/Chat.ts";
import { ChatPlacement } from "../../features/chat/components/chatModel.ts";
import { LocaleSchema } from "../../i18n/localePrefix.ts";

export const AgentPage = Html.component({
  name: "AgentPage",
  props: Schema.Struct({
    locale: LocaleSchema,
    agentId: AgentId,
    agentName: Schema.String,
    maybeDescription: Schema.Option(Schema.String),
    ground: CrowGround,
    initialDraft: Schema.String,
  }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props }) => [Head.title(props.agentName)],
  view: (h) => Chat(h, { props: { ...h.props, placement: ChatPlacement.Full() } }),
});
