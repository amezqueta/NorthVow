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

## In Projectbook's own chat and review, the AI proposes the changes; the person accepts or rejects them

- Reason: the person decides what is true in the project.

## The AI is critical: it questions decisions, looks for friction and proposes improvements

- Reason: the goal is a good product, not agreement.

## Each link leads to the exact spot and opens beside what was being looked at

- Reason: jumping from one place to another loses the thread.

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
