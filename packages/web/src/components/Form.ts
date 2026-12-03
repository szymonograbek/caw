import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { space } from "./tokens.stylex.ts";

const styles = stylex.create({
  form: {
    gap: space.lg,
    display: "flex",
    flexDirection: "column",
  },
  actions: {
    gap: space.sm,
    display: "flex",
    justifyContent: "flex-end",
    paddingTop: space.xs,
  },
});

export const Form = <M, F extends View.Children<M>, A extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly onSubmit: M; readonly fields: F; readonly actions: A },
) =>
  h.form
    .on("submit", options.onSubmit)
    .class(className(styles.form))
    .children(options.fields, h.div.class(className(styles.actions)).children(options.actions));
