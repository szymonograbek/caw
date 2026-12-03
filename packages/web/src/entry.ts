import { Runtime } from "foldkit";
import { Message } from "./message.ts";
import { Model } from "./model.ts";
import { subscriptions } from "./subscription.ts";
import { init, update } from "./update.ts";
import { view } from "./view.ts";
import { CawApi } from "./runtime/caw-api.ts";
import { registerPageEditor } from "./ui/page-editor/page-editor-element.ts";

registerPageEditor(customElements);

const application = Runtime.makeApplication({
  Model,
  init,
  update,
  view,
  subscriptions,
  resources: CawApi.layer,
  container: document.getElementById("root"),
  routing: {
    onUrlRequest: (request) => Message.ClickedLink({ request }),
    onUrlChange: (url) => Message.ChangedUrl({ url }),
  },
  devTools: { Message },
});

Runtime.run(application);
