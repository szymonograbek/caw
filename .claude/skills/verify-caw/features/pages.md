# Pages

A Page is Markdown the person and Agents write together. The person writes what they need; 20 seconds after their last save, the Page review runs: the main Agent reads the Page and hands the work to the right Agent, which writes its results on the Page. The person can also select text and comment, and an Agent answers in the thread.

## Sub-features

- `page-create` creates the Page when the person leaves its title.
- `page-review` has an Agent fill the Page after the person stops editing.
- `page-comment` answers a comment on selected text.

## How to get to it (user POV)

- `link "Pages"`, then `link "New page"` (or `Create your first page` when there are none).
- `Add subpage` at the bottom of a Page.

## Driving it

Preconditions: baseline.

- **Create.** Click `Pages`, then `New page`. The caret starts in the title, so type without clicking first: `Fruit list e2e N`, press Enter, then type `[caw e2e N] Add a bullet list of exactly three fruits below this line.` The address becomes `/pages/fruit-list-e2e-n`, and `V api /pages` lists the Page.
- **Review.** Stay on the Page. Within 2 minutes the top bar shows `link "<Agent> is working on Fruit list e2e N"`, then the snapshot shows `list "List" [3 items]` under your line. `V api /pages/<id>` returns the same `content`, with `work` back to `Idle`.
- **Comment.** Double-click one fruit's word, click `button "Comment"` in the toolbar, type `[caw e2e N] Replace this with a different yellow fruit. Reply in one sentence.` in `textbox "Comment on the selected text"`, and click the panel's `button "Comment"` (the last one). Within a minute the thread shows the Agent's reply, and the Page shows the new fruit. `V api /pages/<id>/comments` holds both comments.
- **Proof.** A screenshot of the filled Page and one of the answered thread.

## Gotchas

- Clicking into the editor before typing puts the text in the body, and the Page stays `Untitled` until you leave it.
- The toolbar's `Comment` and the panel's `Comment` share a name. Use `.last()` for the panel's.
- After the reply, the thread may say `The text this comment was on is gone.` because the Agent replaced the quoted word. That is expected.
