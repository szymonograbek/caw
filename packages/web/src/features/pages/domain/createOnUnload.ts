import type { NewPage } from "@caw/plugin-web/page";
import { Option } from "effect";
import { Creation, EditorPage } from "./editorPage.ts";
import { createRequest, creationOf, isBlankDraft } from "./newPage.ts";

/**
 * The request that creates the draft as its tab closes or reloads, when it holds something
 * Caw may not have: the tab's requests other than this one stop with it, and a draft not
 * created by then is lost. A draft being created is sent again with what was typed since,
 * against what that create carries, as the create may stop before it lands; Caw makes one
 * Page of the two, whichever arrives first. A refused draft goes again as Try again would
 * send it. An empty draft, and one that may already be a Page, send nothing; a saved Page's
 * edit goes with `SaveOnLeave`.
 */
export const createOnUnload = (page: EditorPage, untitledTitle: string): Option.Option<NewPage> =>
  EditorPage.match(page, {
    Finding: () => Option.none(),
    Saved: () => Option.none(),
    New: (draft) => {
      const latest = creationOf(draft, untitledTitle);

      return Creation.match(draft.creation, {
        Writing: () =>
          isBlankDraft(draft.text)
            ? Option.none()
            : Option.some(createRequest(latest, latest.content)),
        Creating: ({ sent }) =>
          Option.some(
            isBlankDraft(draft.text)
              ? createRequest({ ...latest, content: sent }, sent)
              : createRequest(latest, sent),
          ),
        Failed: ({ problem }) =>
          isBlankDraft(draft.text)
            ? Option.none()
            : Option.some(
                createRequest(
                  problem === "NotFound" ? { ...latest, parentId: Option.none() } : latest,
                  latest.content,
                ),
              ),
      });
    },
  });
