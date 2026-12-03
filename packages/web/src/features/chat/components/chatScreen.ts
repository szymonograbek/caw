import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { ApiError } from "#domain/apiProblem";
import { LoadState, loadStateOf } from "#domain/loadState";
import type { Transcript } from "../domain/transcript.ts";
import type { ChatModel, ChatProps } from "./chatModel.ts";
import { Outbox, SessionRequest } from "./chatModel.ts";

export type ChatScreen = Readonly<{
  props: ChatProps;
  model: ChatModel;
  transcript: LoadState<Transcript>;
}>;

export const freshChat = (props: ChatProps): ChatModel => ({
  shown: props,
  draft: props.initialDraft,
  outbox: Outbox.Empty(),
  sessionRequest: SessionRequest.None(),
  maybeNotice: Option.none(),
});

const ownTranscript = (
  result: AsyncResult.AsyncResult<Transcript, ApiError>,
  props: ChatProps,
): LoadState<Transcript> => {
  const state = loadStateOf(result);

  return LoadState.$is("Loaded")(state) && state.value.agentId !== props.agentId
    ? Option.match(AsyncResult.error(result), {
        onNone: () => LoadState.Loading(),
        onSome: (error) => LoadState.Failed({ problem: error.problem }),
      })
    : state;
};

export const chatScreen = (
  model: ChatModel,
  props: ChatProps,
  result: AsyncResult.AsyncResult<Transcript, ApiError>,
): ChatScreen => {
  const isPreviousChat =
    AsyncResult.isSuccess(result) &&
    result.value.agentId !== props.agentId &&
    result.value.agentId === model.shown.agentId;

  if (isPreviousChat) {
    return { props: model.shown, model, transcript: LoadState.Loaded({ value: result.value }) };
  }

  return {
    props,
    model: model.shown.agentId === props.agentId ? { ...model, shown: props } : freshChat(props),
    transcript: ownTranscript(result, props),
  };
};
