import { Data, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { ApiError, ApiProblem } from "./apiProblem.ts";

export type LoadState<A> = Data.TaggedEnum<{
  Loading: {};
  Failed: { readonly problem: ApiProblem };
  Loaded: { readonly value: A };
}>;

interface LoadStateDefinition extends Data.TaggedEnum.WithGenerics<1> {
  readonly taggedEnum: LoadState<this["A"]>;
}

export const LoadState = Data.taggedEnum<LoadStateDefinition>();

const failedState = <A>(failure: AsyncResult.Failure<A, ApiError>): LoadState<A> => {
  if (Option.isSome(failure.previousSuccess)) {
    return LoadState.Loaded({ value: failure.previousSuccess.value.value });
  }

  if (failure.waiting) {
    return LoadState.Loading();
  }

  return Option.match(AsyncResult.error(failure), {
    onNone: () => LoadState.Failed({ problem: "Unavailable" }),
    onSome: (error) => LoadState.Failed({ problem: error.problem }),
  });
};

export const loadStateOf = <A>(result: AsyncResult.AsyncResult<A, ApiError>): LoadState<A> =>
  AsyncResult.match(result, {
    onInitial: () => LoadState.Loading(),
    onFailure: failedState,
    onSuccess: ({ value }) => LoadState.Loaded({ value }),
  });

export const loadedValue = <A>(state: LoadState<A>): Option.Option<A> =>
  LoadState.$match(state, {
    Loading: () => Option.none(),
    Failed: () => Option.none(),
    Loaded: ({ value }) => Option.some(value),
  });
