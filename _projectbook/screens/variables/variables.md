---
description: The data that repeats, in a compact table
---

# Variables

A table with folder, key, value, unit, what it is for and where it is used. It is changed in the cell itself and filtered by the ones with no value, in conflict or unused. The folder comes from the key or from where it is used.

The table is compact, because a project can have hundreds. Each fact is written only once. Documents cite it by its key and, if the key changes, so do its citations.

Opening where a fact is used shows each phrase that cites it, with a link to it; where the key is cited is always known, searching the documents for a literal value runs when a row is opened, when a folder card is edited, when `AGENTS.md` is generated, or for a new variable from its button. Of a password only the name is stored. The file goes into Git.

Adding a variable can search all the documents for the value it holds and replace matches with the key. Each variable can do the reverse: write its value back where the key is cited. Matches are whole words and prompt text is left untouched. Each occurrence is shown with its context to pick which ones to replace, and the replacements arrive as proposals the person accepts or rejects, one for each document, in a thread of their own. Only text and numbers are searched and written back.

## How it will look

[Design of Variables](variables.html)
