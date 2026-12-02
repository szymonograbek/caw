import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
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

/** A form with its fields stacked and its buttons in a row at the end. */
export const form = <Message>(
  config: Readonly<{
    onSubmit: Message;
    fields: ReadonlyArray<Html>;
    actions: ReadonlyArray<Html>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.form(
    [h.OnSubmit(config.onSubmit), h.Class(className(styles.form))],
    [...config.fields, h.div([h.Class(className(styles.actions))], [...config.actions])],
  );
