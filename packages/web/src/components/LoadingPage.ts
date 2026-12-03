import type { Html } from "effect/ui/html";
import { CenteredPage } from "./ChatLayout.ts";
import { Skeleton } from "./Skeleton.ts";

export const LoadingPage = <M>(h: Html.H<M>, options: { readonly label: string }) =>
  CenteredPage(h, { header: null, content: Skeleton(h, { label: options.label, rows: 2 }) });
