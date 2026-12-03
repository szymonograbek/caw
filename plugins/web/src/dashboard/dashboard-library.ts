import type { DefinedComponent } from "@openuidev/lang-core";
import { createLibrary, defineComponent } from "@openuidev/lang-core";
import { z } from "zod";

/*
 * Caw's OpenUI component library: what the Main Agent may write in
 * `dashboard.oui`. The parser maps each call's positional arguments to props in
 * the order of these zod objects, so names and order must match the Blocks in
 * `dashboard-node.ts`; `dashboard-reader.test.ts` fails when they drift.
 * Components carry no renderer: the server only parses, and the web client
 * renders the Block tree with its own primitives.
 */

/** Any Block, for a container's `children`. A getter, because Section contains Sections. */
const anyBlock = (): z.ZodType => z.union(blocks.map((component) => component.ref));

const Section = defineComponent({
  name: "Section",
  description: "A titled group of blocks, one under another.",
  props: z.object({
    title: z.string(),
    get children(): z.ZodArray<z.ZodType> {
      return z.array(anyBlock());
    },
  }),
  component: null,
});

const Row = defineComponent({
  name: "Row",
  description: "Blocks side by side, wrapping on a narrow screen. Use it for a few Metrics.",
  props: z.object({
    get children(): z.ZodArray<z.ZodType> {
      return z.array(anyBlock());
    },
  }),
  component: null,
});

const Metric = defineComponent({
  name: "Metric",
  description:
    'One number or short value with its label, such as Metric("Budget", "2000 PLN"). The optional hint is a short line under it, such as "3 days left".',
  props: z.object({ label: z.string(), value: z.string(), hint: z.string().optional() }),
  component: null,
});

const Text = defineComponent({
  name: "Text",
  description: "Markdown prose: a note, a summary, a short list of links.",
  props: z.object({ markdown: z.string() }),
  component: null,
});

const List = defineComponent({
  name: "List",
  description: "A titled list of short plain-text items.",
  props: z.object({ title: z.string(), items: z.array(z.string()) }),
  component: null,
});

const Progress = defineComponent({
  name: "Progress",
  description: "A labelled bar; percent runs from 0 to 100.",
  props: z.object({ label: z.string(), percent: z.number().min(0).max(100) }),
  component: null,
});

const PageLink = defineComponent({
  name: "PageLink",
  description:
    "A link to one of the person's Pages, by its id (`caw page list` prints the ids), with the text to show.",
  props: z.object({ pageId: z.string(), label: z.string() }),
  component: null,
});

const blocks: ReadonlyArray<DefinedComponent<z.ZodObject, null>> = [
  Section,
  Row,
  Metric,
  Text,
  List,
  Progress,
  PageLink,
];

const Dashboard = defineComponent({
  name: "Dashboard",
  description: "The root: the Dashboard's title over a column of blocks.",
  props: z.object({
    title: z.string(),
    get children(): z.ZodArray<z.ZodType> {
      return z.array(anyBlock());
    },
  }),
  component: null,
});

export const dashboardLibrary = createLibrary({
  components: [Dashboard, ...blocks],
  root: "Dashboard",
});

/** A program that shows the components together, for the Guide; a test keeps it free of problems. */
export const dashboardExample = `root = Dashboard("This week", [now, pages])
now = Section("Now", [numbers, Progress("Homelab build", 40)])
numbers = Row([Metric("GPU budget", "2000 PLN", "set on Monday"), Metric("Pages in progress", "2")])
pages = Section("Pages", [PageLink("homelab-pc-research", "Homelab PC research"), Text("The Homelab Researcher is comparing GPUs.")])`;
