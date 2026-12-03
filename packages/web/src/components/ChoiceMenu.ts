import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html } from "effect/ui/html";
import { Menu } from "effect/ui/kit";
import { className } from "./className.ts";
import type { CrowGround } from "./Crow.ts";
import { Crow } from "./Crow.ts";
import type { IconName } from "./Icon.ts";
import { Icon } from "./Icon.ts";
import { breakpoint, color, font, motion, radius, shadow, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  trigger: {
    borderColor: color.transparent,
    borderRadius: radius.md,
    borderStyle: "solid",
    borderWidth: size.hairline,
    gap: space.sm,
    paddingInline: space.xs,
    alignItems: "center",
    backgroundColor: { default: color.raised, ":hover": color.selected },
    color: color.text,
    cursor: "pointer",
    display: "flex",
    fontFamily: font.sans,
    fontSize: font.sizeSm,
    fontWeight: font.weightSemibold,
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineOffset: { default: null, ":focus-visible": space.xxs },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
    transitionDuration: motion.fast,
    transitionProperty: "background-color",
    transitionTimingFunction: motion.ease,
    maxWidth: size.menu,
    minHeight: size.control,
    minWidth: space.none,
  },
  triggerText: {
    overflow: "hidden",
    display: { default: "block", [breakpoint.narrow]: "none" },
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    minWidth: space.none,
  },
  chevron: {
    alignItems: "center",
    color: color.muted,
    display: "flex",
    flexShrink: 0,
  },
  face: {
    borderRadius: radius.sm,
    overflow: "hidden",
    display: "flex",
    flexShrink: 0,
  },
  positioner: {
    margin: space.none,
    padding: space.none,
    borderWidth: space.none,
    overflow: "visible",
    backgroundColor: color.transparent,
  },
  popup: {
    padding: space.xs,
    borderColor: color.border,
    borderRadius: radius.lg,
    borderStyle: "solid",
    borderWidth: size.hairline,
    backgroundColor: color.surface,
    boxShadow: shadow.dialog,
    boxSizing: "border-box",
    color: color.text,
    display: "flex",
    flexDirection: "column",
    fontFamily: font.sans,
    outlineStyle: "none",
    maxHeight: `min(${size.menuMaxHeight}, var(--available-height))`,
    width: `min(${size.menu}, calc(100vw - 2 * ${space.lg}))`,
  },
  heading: {
    paddingBlock: space.sm,
    paddingInline: space.md,
    color: color.faint,
    fontSize: font.sizeXs,
    paddingBlockEnd: space.xs,
  },
  choices: {
    overscrollBehavior: "contain",
    display: "flex",
    flexDirection: "column",
    minHeight: space.none,
    overflowY: "auto",
  },
  row: {
    borderRadius: radius.md,
    gap: space.md,
    paddingBlock: space.sm,
    paddingInline: space.md,
    alignItems: "center",
    backgroundColor: { default: color.transparent, ":focus": color.hover },
    cursor: "pointer",
    display: "flex",
    outlineStyle: "none",
    minWidth: space.none,
  },
  chosen: {
    backgroundColor: { default: color.selected, ":focus": color.selected },
  },
  lines: {
    gap: space.xxs,
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: space.none,
  },
  title: {
    overflow: "hidden",
    fontSize: font.sizeSm,
    fontWeight: font.weightSemibold,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  detail: {
    gap: space.xs,
    overflow: "hidden",
    alignItems: "center",
    color: color.faint,
    display: "flex",
    fontSize: font.sizeXs,
    whiteSpace: "nowrap",
  },
  live: {
    color: color.text,
  },
  detailText: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    minWidth: space.none,
  },
  dot: {
    borderRadius: radius.full,
    backgroundColor: color.accent,
    flexShrink: 0,
    height: size.dot,
    width: size.dot,
  },
  check: {
    color: color.text,
    display: "flex",
    flexShrink: 0,
  },
  separator: {
    marginBlock: space.xs,
    backgroundColor: color.border,
    flexShrink: 0,
    height: size.hairline,
  },
  action: {
    color: { default: color.muted, ":focus": color.text },
    fontSize: font.sizeSm,
    fontWeight: font.weightMedium,
  },
});

/** A line under a choice's title: `Live` when it reports work in progress. */
export interface ChoiceDetail {
  readonly text: string;
  readonly tone: "Live" | "Quiet";
}

export interface MenuChoice {
  readonly value: string;
  readonly title: string;
  readonly ground: CrowGround;
  readonly maybeDetail: Option.Option<ChoiceDetail>;
  readonly isChosen: boolean;
}

interface MenuAction {
  readonly value: string;
  readonly label: string;
  readonly icon: IconName;
}

export interface ChoiceMenuOptions<M> {
  readonly isOpen: boolean;
  /** Names the trigger in full; the trigger shows it truncated, or only its crow on narrow screens. */
  readonly label: string;
  readonly ground: CrowGround;
  readonly heading: string;
  readonly choices: ReadonlyArray<MenuChoice>;
  readonly actions: ReadonlyArray<MenuAction>;
  readonly onRequestOpen: M;
  readonly onRequestClose: M;
  readonly onPick: (value: string) => M;
}

const face = <M>(h: Html.H<M>, ground: CrowGround, crowSize: "Tiny" | "Small") =>
  h.span
    .class(className(styles.face))
    .children(Crow(h, { ground, size: crowSize, isCalling: false }));

const detailLine = <M>(h: Html.H<M>, detail: ChoiceDetail) =>
  h.span
    .class(className(styles.detail, detail.tone === "Live" && styles.live))
    .children(
      detail.tone === "Live" ? h.span.class(className(styles.dot)) : null,
      h.span.class(className(styles.detailText)).children(detail.text),
    );

/** A button showing the current choice, opening a menu of crow-faced choices with actions below them. */
export const ChoiceMenu = <M>(h: Html.H<M>, options: ChoiceMenuOptions<M>) =>
  Menu(h, {
    props: {
      open: options.isOpen,
      items: [
        ...options.choices.map((choice) => ({
          value: choice.value,
          label: choice.title,
          checked: choice.isChosen,
        })),
        ...options.actions.map((action) => ({ value: action.value, label: action.label })),
      ],
      side: "bottom",
      align: "end",
      sideOffset: 8,
      collisionPadding: 16,
    },
    onEmit: {
      RequestedOpen: () => options.onRequestOpen,
      RequestedClose: () => options.onRequestClose,
      Picked: ({ value }) => options.onPick(value),
      Highlighted: () => undefined,
      RequestedQuery: () => undefined,
      Settled: () => undefined,
    },
    view: (menu) =>
      h.div.children(
        menu
          .trigger({ element: h.button })
          .attrs({ "aria-label": options.label, title: options.label })
          .class(className(styles.trigger))
          .children(
            face(h, options.ground, "Tiny"),
            h.span.class(className(styles.triggerText)).children(options.label),
            h.span
              .class(className(styles.chevron))
              .children(Icon(h, { name: "chevronDown", size: "Small" })),
          ),
        menu.positioner(h.div.class(className(styles.positioner))).children(
          menu.popup(h.div.class(className(styles.popup))).children(
            h.div
              .attr("aria-hidden", "true")
              .class(className(styles.heading))
              .children(options.heading),
            menu
              .radioGroup(
                h.div.attr("aria-label", options.heading).class(className(styles.choices)),
              )
              .children(
                options.choices.map((choice) =>
                  menu
                    .radioItem({ element: h.div, value: choice.value, closeOnClick: true })
                    .attr("title", choice.title)
                    .class(className(styles.row, choice.isChosen && styles.chosen))
                    .children(
                      face(h, choice.ground, "Small"),
                      h.span.class(className(styles.lines)).children(
                        h.span.class(className(styles.title)).children(choice.title),
                        Option.match(choice.maybeDetail, {
                          onNone: () => null,
                          onSome: (detail) => detailLine(h, detail),
                        }),
                      ),
                      menu
                        .radioItemIndicator({ element: h.span, value: choice.value })
                        ?.class(className(styles.check))
                        .children(Icon(h, { name: "check", size: "Small" })),
                    ),
                ),
              ),
            options.actions.length === 0
              ? null
              : menu.separator(h.div.class(className(styles.separator))),
            options.actions.map((action) =>
              menu
                .item({ element: h.div, value: action.value })
                .class(className(styles.row, styles.action))
                .children(Icon(h, { name: action.icon, size: "Small" }), action.label),
            ),
          ),
        ),
      ),
  });
