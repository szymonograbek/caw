# Dashboard

Home shows the Dashboard, which the main Agent writes in OpenUI Lang. While it is empty, Home offers `Ask Caw`, which opens the main Agent's chat with a prompt to build it.

## Sub-features

- `dashboard-ask` prefills the main chat from Home.
- `dashboard-render` shows the Dashboard the Agent wrote on Home.

## How to get to it (user POV)

- `link "Home"` while the Dashboard is empty: `heading "Ask Caw to build your dashboard"` and `button "Ask Caw"`.
- Asking any Agent's chat to change the Dashboard.

## Driving it

Preconditions: baseline, at least one Page (from `pages.md`), and `V api /dashboard` returns `{"_tag":"Empty"}`.

- **Ask.** On Home, click `Ask Caw`. The page moves to the main Agent's chat with `Send` enabled, since the box holds the prompt. Click the box, press End, type ` [caw e2e N] Keep it to one tile listing my pages.` and press Enter.
- **Reply.** The reply says it built the Dashboard. `V messages main 2` shows the prompt starting `Build my dashboard:` and the reply.
- **Render.** Click `Home`. It shows `heading "Your pages"` (or the tile's title) with a link per Page. `V api /dashboard` returns `"_tag":"Ready"` with `"problems":[]`.
- **Proof.** A screenshot of Home with the Dashboard.

## Gotchas

- A Dashboard that does not parse shows `The dashboard did not come out right` on Home and `"_tag":"Invalid"` from the API. That is a failure.
- To see `Ask Caw` again, reset the state as `../SKILL.md` describes.
