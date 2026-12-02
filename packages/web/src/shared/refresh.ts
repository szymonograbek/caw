import { defineTaggedUnion } from "foldkit/schema";

/**
 * Whether a load of something the server changes is in flight. A change
 * announced during a load makes it `RunningStale`: its answer may predate the
 * change, so one more load follows it. Only one load runs at a time, so the
 * answers arrive in the order they were asked for.
 */
export const Refresh = defineTaggedUnion({
  Idle: {},
  Running: {},
  RunningStale: {},
});

export type Refresh = typeof Refresh.Type;

/** The next refresh state, and whether the caller starts a load now. */
export type RefreshStep = Readonly<{ refresh: Refresh; shouldLoad: boolean }>;

/** The server announced a change. */
export const requestRefresh = (refresh: Refresh): RefreshStep =>
  Refresh.match(refresh, {
    Idle: () => ({ refresh: Refresh.Running(), shouldLoad: true }),
    Running: () => ({ refresh: Refresh.RunningStale(), shouldLoad: false }),
    RunningStale: () => ({ refresh, shouldLoad: false }),
  });

/** The load answered, or failed. */
export const settleRefresh = (refresh: Refresh): RefreshStep =>
  Refresh.match(refresh, {
    Idle: () => ({ refresh, shouldLoad: false }),
    Running: () => ({ refresh: Refresh.Idle(), shouldLoad: false }),
    RunningStale: () => ({ refresh: Refresh.Running(), shouldLoad: true }),
  });
