---
description: What holds across the whole project
---

# Rules

## Everything in `_projectbook`, except `.cache` and `README.md`, is the reality of the project: no history, discarded ideas, doubts, states or comments about the text itself

- Reason: it is the only source of truth. Marking one part as decided would cast doubt on the rest.

## Think of the person first: the project is understood at a glance from the map

- Reason: the tool exists so nobody has to hunt for where each thing was decided.

## Each folder is a section, with a document of the same name that gives it context

- Reason: it is always clear where to start reading.

## Each .md starts with metadata between `---`: only what another view needs

- Reason: the map and the indexes come from there, so each fact is written once.

## Each fact is written only once: what repeats is a variable

- Reason: two copies end up saying different things.

## Each resource lives in the folder of the document that uses it, and that document links it; what all of them share lives at the root

- Reason: away from its context, nobody knows what it is for.

## A design always says the same as its documents: whoever changes a screen or a decision updates the designs that show it in the same change

- Reason: what is built is copied from the designs, and an old one contradicts what was decided.

## In Projectbook's own chat and review, the AI proposes the changes; the person accepts or rejects them

- Reason: the person decides what is true in the project.

## The AI is critical: it questions decisions, looks for friction and proposes improvements

- Reason: the goal is a good product, not agreement.

## A link leads to the exact spot: in another document it opens beside what was being looked at, except in Read everything, where it goes to its part of the same page

- Reason: jumping loses the thread, and Read everything is one long page where the reading continues.

## `AGENTS.md` carries the minimum and says where the rest is

- Reason: it is read in full in every work session.

## Store data only in files, without SQLite or any other database

- Reason: the knowledge travels in Git with the project and can be edited by hand.

## Do not expose the web app to the network: it only serves this machine

- Reason: the API reads and writes files without asking for a password.

## The interface, the errors, this project's documents, the code and its comments are in English

- Reason: anyone can use it and contribute to it.

## It must work on Windows: case-insensitive paths, CRLF and files locked for an instant

- Reason: that is where it is used.

## Never lose the person's text: warn if the file has changed on disk

- Reason: the chat, the editor and Git write to the same files.
- Scope: `src/**`

## Keep what is between `<!--prompt-->` and `<!--/prompt-->` word for word

- Reason: a reworded prompt changes how the AI behaves.

## Write documents as prose in paragraphs; use a heading when a document holds two distinct things, and many headings is a sign the document should split into separate ones.

- Reason: Without a division criterion, documents grow flat and without identity.

## When editing a design, propose the same fix in the sibling designs of its folder; never change them without proposing it.

- Reason: Sibling designs drift apart and the folder looks inconsistent.

## A list with many items shows a limited number and loads more as the person scrolls.

- Reason: Rendering everything at once slows the interface.

## While content loads, show a skeleton placeholder in its final shape, never an empty space.

- Reason: An empty area while loading reads as broken.

## Blocks repeated across designs carry the same `shared-block` name; each design keeps its own copy and nothing is unified without confirmation.

- Reason: A clear name says the block is shared, not a generic attribute.

## If a design links a stylesheet that does not exist, create design.css at the root with the shared variables and classes before rendering the design.

- Reason: Designs linked to a missing stylesheet render unstyled and break the shared look.
