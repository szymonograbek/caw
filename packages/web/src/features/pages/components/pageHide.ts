import { Effect, Option } from "effect";

/**
 * Runs `onHide` while the tab closes or reloads with `node` on screen, until the scope closes.
 * A page the browser keeps to show again on Back (`persisted`) runs on when it comes back, so
 * only a page that is going away counts.
 *
 * `onHide` must start what it sends before it returns: the browser runs nothing the listener
 * leaves for later, so a fiber it forks has to reach its request at once.
 */
export const whilePageHides = (node: Element, onHide: () => void) => {
  const listener = (event: PageTransitionEvent) => {
    if (!event.persisted) {
      onHide();
    }
  };

  return Option.match(Option.fromNullishOr(node.ownerDocument.defaultView), {
    onNone: () => Effect.void,
    onSome: (view) =>
      Effect.acquireRelease(
        Effect.sync(() => view.addEventListener("pagehide", listener)),
        () => Effect.sync(() => view.removeEventListener("pagehide", listener)),
      ),
  });
};
