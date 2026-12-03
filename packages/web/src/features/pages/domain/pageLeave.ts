import { PageEdit } from "@caw/plugin-web/page";
import { Option, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { isUntouched } from "./newPage.ts";
import type { PageDraft } from "./pageDraft.ts";
import { unsavedEdit } from "./pageDraft.ts";

/**
 * What happens to a Page when the person leaves it: nothing, a save of the edit not yet
 * saved, or removing a Page nobody wrote on, so a one-click New page leaves nothing behind.
 */
export const PageLeave = UiSchema.TaggedEnum({
  Keep: {},
  SaveDraft: { edit: PageEdit },
  Discard: { expected: Schema.String },
});

export type PageLeave = typeof PageLeave.Type;

/**
 * An unsaved edit always wins over discarding: the person typed something. `content` is the
 * Page as the server last answered it; the server removes the Page only while its file still
 * holds `expected`, so an Agent's write since then keeps it.
 */
export const leaveOf = (content: string, draft: PageDraft, untitledTitle: string): PageLeave =>
  Option.match(unsavedEdit(draft), {
    onSome: (edit) => PageLeave.SaveDraft({ edit }),
    onNone: () =>
      isUntouched(content, untitledTitle)
        ? PageLeave.Discard({ expected: content })
        : PageLeave.Keep(),
  });
