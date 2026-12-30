<!-- projectbook:start · generated from _projectbook; do not edit here -->
# Projectbook

Local web app where everything about a game, a website or a tool lives in a single place before it is built

It is the bible of the project. The person takes it in at a glance on a map, a critical AI helps define it better, and the AI that builds it works from those premises as if they were a constitution.

## Technology

SvelteKit with Svelte 5 and TypeScript, on Node 22.17 or later.

## Commands

- Dev server: `npm run dev`
- Types: `npm run check`
- Tests: `npm test`
- Build: `npm run build`

## Rules

- Everything in `_projectbook`, except `.cache` and `README.md`, is the reality of the project: no history, discarded ideas, doubts, states or comments about the text itself
- Think of the person first: the project is understood at a glance from the map
- Each folder is a section, with a document of the same name that gives it context
- Each .md starts with metadata between `---`: only what another view needs
- Each fact is written only once: what repeats is a variable
- Each resource lives in the folder of the document that uses it, and that document links it; what all of them share lives at the root
- A design always says the same as its documents: whoever changes a screen or a decision updates the designs that show it in the same change
- In Projectbook's own chat and review, the AI proposes the changes; the person accepts or rejects them
- The AI is critical: it questions decisions, looks for friction and proposes improvements
- A link leads to the exact spot: in another document it opens beside what was being looked at, except in Read everything, where it goes to its part of the same page
- `AGENTS.md` carries the minimum and says where the rest is
- Store data only in files, without SQLite or any other database
- Do not expose the web app to the network: it only serves this machine
- The interface, the errors, this project's documents, the code and its comments are in English
- It must work on Windows: case-insensitive paths, CRLF and files locked for an instant
- Keep what is between `<!--prompt-->` and `<!--/prompt-->` word for word

When touching `src/**`:

- Never lose the person's text: warn if the file has changed on disk

## Out of scope

- Building the final product: another AI does that.
- Agents, experts or skills for that other AI.
- Real-time collaboration: Git is used for that.

## Done means

- The types, the tests and the build pass.

## Every decision goes in `_projectbook`

Any change to the code that takes a decision writes it in `_projectbook` as part of the same change, without waiting to be asked. A decision is whatever the documents do not say yet or no longer say right: how something behaves or looks, a limit, a format, a dependency, or a way out chosen because something was missing.

- Write it in the document of its folder, by fixing the phrase that is no longer true. If it holds across the whole project, write it in `_projectbook/rules.md`.
- Write only how the product is now, with the reason if it is not obvious. No history or list of changes.
- If it goes against what a document says, ask the person before changing either of them.
- If nothing was decided, as in a refactor or a fix that returns to what is written, no document changes.
- The change is not finished until its decisions are written. At the end, say which ones you took and in which document each one is.

## Where everything is

Before changing anything, read the document of its folder; its index leads to the ones inside. What they say is what has to be built. If the task clashes with them or something is missing, say so before going on. The `.html` files next to a document are its design: what is built has to look like them, with the values of `_projectbook/design.css`.

- Vision: What problem it solves and what sets it apart from a pile of notes → `_projectbook/vision/vision.md`
- Personas: Who uses it and in what situation, one folder per persona → `_projectbook/personas/personas.md`
- Functions: What the tool does and how it behaves → `_projectbook/functions/functions.md`
- Screens: What is seen and how it is operated → `_projectbook/screens/screens.md`
- Data: What _projectbook stores and in what format → `_projectbook/data/data.md`

## Key values

- `{{llm.url}}` = `http://127.0.0.1:8080/v1`

## Environment variables

- `PROJECTBOOK_ROOT`: project folder that is opened
- `PROJECTBOOK_LLM_URL`: another AI server
- `PROJECTBOOK_LLM_MODEL`: model to use, required with a key
- `PROJECTBOOK_LLM_KEY`: key of the AI server, if it asks for one
<!-- projectbook:end -->
