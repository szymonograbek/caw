# A durable Event log that Agents react to through Triggers

Agents today act only when a person writes or a Schedule fires. To act when something happens (an email arrives, another Agent finishes), core keeps an **Event log**: a numbered sqlite table of typed Events, each `{ seq, type, data, at }` with `type` written `<source>.<name>`. Core logs a few of its own (`core.turn_ended`), each Plugin publishes under its own name (an Executor Watch named `inbox` logs `executor.inbox`), and `caw event emit` publishes `custom.*` ones for scripts. A **Trigger** is an Agent's standing instruction, added with `caw trigger add` once the person agreed to it: an Event type, optional field filters, an optional plain-language condition, a prompt and a Conversation. A matching Event is delivered to that Conversation as a task, so the person sees the work in the chat it was agreed in.

The in-process `CawEvent` PubSub stays as it is. It carries live objects, loses everything on a crash and is for Plugins only. The Event log is a separate, smaller stream of JSON facts that survives a crash and that an Agent can read, filter and act on. We rejected logging every `CawEvent`: most are noise to an Agent (Harness events, typing), and their shapes are internal.

Durability is the reason the log is a table and not a queue in memory:

- An Event is written to the log before anyone hears about it, so a crash never loses a published Event.
- A publisher may give an Event a `key`; a second Event with the same type and key is dropped. A Plugin that polls (Gmail) can then publish again after a crash without making duplicates, and saves its own cursor only after publishing.
- Readers resume from a cursor (`after(seq)` replays the log, then follows it), so Events published while the Triggers Plugin was down or busy are handled when it catches up.
- Each Trigger's firing on an Event is a row, unique per Trigger and Event, written `pending` before delivery and `delivered` after. Pending firings are delivered again at start. A crash mid-delivery can repeat a delivery, never lose one: an Agent asked twice about one email is better than an email never looked at.

Matching runs in two steps, cheapest first. Field filters (`account=me@x.com`, `subject~invoice`) cost nothing and run first. A condition ("it is about coding") goes to a small model through the Harness's `answer`, which returns JSON for a given schema (`{ matches, reason }`); only a match wakes the Agent, and the reason goes into the delivered task. We rejected a Background Turn for the check: it opens a full Session with Memory and tools for a yes or no.

A Trigger that its own work sets off again (a Trigger on `core.turn_ended` of the Agent it wakes) would loop. Each Trigger has a firing limit per hour (default 10); a firing over it is recorded as skipped. We rejected tracking which Turn each Event came from: the limit stops every loop, direct or through other Agents, with one counter.

Agreement is the Agent's job, not core's: the `triggers` Guide page and the tool's help tell the Agent to propose a Trigger and add it only after the person agrees, as with Schedules. Caw enforces no approval step (ADR 0001).
