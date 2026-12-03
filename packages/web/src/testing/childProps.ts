import { Predicate } from "effect";
import type { Locator } from "effect/ui/testing";

const keyedChild = (node: Locator.Node, key: string): Locator.Node | undefined => {
  if (Predicate.isTagged(node, "Child") && Predicate.hasProperty(node, "key") && node.key === key) {
    return node;
  }

  for (const child of node.children ?? []) {
    const found = keyedChild(child, key);

    if (found !== undefined) {
      return found;
    }
  }

  return undefined;
};

/**
 * The props a Scene's view passed to its child component placed with `key`. A Scene renders
 * each child as a leaf that holds those props, and runs no child's own view.
 */
export const childProps = (root: Locator.Node, key: string): Locator.Node["props"] =>
  keyedChild(root, key)?.props;
