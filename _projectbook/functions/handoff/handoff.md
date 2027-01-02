---
description: Generate AGENTS.md, the bridge to the AI that builds
---

# Hand off to the AI

`AGENTS.md` is generated. Tools load it on their own, and this way it never contradicts the documents. The screen shows the exact text the AI will read, its approximate tokens and what is missing before starting.

The text copies the description, the goal, the technology, the commands, the title of each rule, what is out of scope and what "done" means, and the colors and type written in `:root` of `design.css`. From the rest it carries only one line per main folder, so the AI opens the one it is going to touch. If there are designs, it says that what is built has to look like them, and that the sections of one are views or states of the same screen.

In every project it orders the AI that builds to write in `_projectbook`, as part of the same change, each decision it takes in the code, and to say at the end where it wrote them. If the decision goes against a document, it asks the person first. A decision that lives only in the code is lost, and the next AI contradicts it.

Projectbook writes only between its markers. The rest of the file belongs to the person. With incomplete or repeated markers it writes nothing. If there is a `CLAUDE.md` that does not import `AGENTS.md`, it offers to add the line.

The screen warns about each value written by hand that is already a variable. A possible secret prevents generating. Conflicts and the [questions](../questions/questions.md) that block the start are what is left to resolve, and it can be generated anyway. Other problems only warn.

## Acceptance criteria

- The person's text in `AGENTS.md` stays the same after generating.
- Generating twice in a row does not change the file.
- No environment variable shows a value.
