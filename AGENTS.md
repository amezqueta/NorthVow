<!-- northvow:start · generated from .northvow; do not edit here -->
# NorthVow

Local web app where everything about a game, a website or a tool lives in a single place before it is built

It is the bible of the project. The person takes it in at a glance on a map, a critical AI helps define it better, and the AI that builds it works from those premises as if they were a constitution.

## Technology

SvelteKit with Svelte 5 and TypeScript, on Node 22.17 or later.

## Commands

- Types: `npm run check`
- Tests: `npm test`
- Build: `npm run build`

## Rules

- Everything in `.northvow`, except `.cache`, is the reality of the project: no history, discarded ideas, doubts, states or comments about the text itself
- Think of the person first: the project is understood at a glance from the map
- Each folder is a section, with a document of the same name that gives it context
- Each .md starts with metadata between `---`: only what another view needs
- Each fact is written only once: what repeats is a variable
- Each resource lives in the folder of the document that uses it, and that document links it
- The AI proposes the changes; the person accepts or rejects them
- The AI is critical: it questions decisions, looks for friction and proposes improvements
- Each link leads to the exact spot and opens beside what was being looked at
- `AGENTS.md` carries the minimum and says where the rest is
- Store data only in files, without SQLite or any other database
- Do not expose the web app to the network: it only serves this machine
- The interface, the errors, this project's documents, the code and its comments are in English
- It must work on Windows: case-insensitive paths, CRLF and files locked for an instant

When touching `src/**`:

- Never lose the person's text: warn if the file has changed on disk

## Out of scope

- Building the final product: another AI does that.
- Agents, experts or skills for that other AI.
- Real-time collaboration: Git is used for that.

## Done means

- The three commands above pass.
- If the behavior changes, so does the document of its folder in `.northvow`.

## Where everything is

Before changing anything, read the document of its folder; its index leads to the ones inside. What they say is what has to be built. If the task clashes with them or something is missing, say so before going on.

- Vision: What problem it solves and what sets it apart from a pile of notes → `.northvow/vision/vision.md`
- Users: Who uses it and in what situation → `.northvow/users/users.md`
- Functions: What the tool does and how it behaves → `.northvow/functions/functions.md`
- Screens: What is seen and how it is operated → `.northvow/screens/screens.md`
- Data: What .northvow stores and in what format → `.northvow/data/data.md`

## Key values

- `{{llm.url}}` = `http://127.0.0.1:8080/v1`

## Environment variables

- `NORTHVOW_ROOT`: project folder that is opened
- `NORTHVOW_LLM_URL`: another AI server
- `NORTHVOW_LLM_MODEL`: model to use, required with a key
- `NORTHVOW_LLM_KEY`: key of the AI server, if it asks for one
<!-- northvow:end -->
