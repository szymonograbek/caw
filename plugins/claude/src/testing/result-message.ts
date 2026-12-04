import type { SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";

/** The fields every SDK result message carries, zeroed; tests add the subtype and outcome. */
export const resultBase = {
  duration_ms: 0,
  duration_api_ms: 0,
  is_error: true,
  num_turns: 1,
  stop_reason: null,
  total_cost_usd: 0,
  usage: {
    cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 0 },
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
    fallback_credit: null,
    inference_geo: "",
    input_tokens: 0,
    iterations: [],
    output_tokens: 0,
    output_tokens_details: { thinking_tokens: 0 },
    server_tool_use: { web_fetch_requests: 0, web_search_requests: 0 },
    service_tier: "standard",
    speed: "standard",
  },
  modelUsage: {},
  permission_denials: [],
  uuid: "00000000-0000-4000-8000-000000000002",
  session_id: "s-1",
} satisfies Partial<SDKResultMessage>;
