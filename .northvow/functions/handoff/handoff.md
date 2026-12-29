---
description: Generate AGENTS.md, the bridge to the AI that builds
---

# Hand off to the AI

- It shows the exact text the AI will read, its approximate tokens and what is missing before starting.
- It copies the description, the goal, the technology, the commands, the title of each rule, what is out of scope and what "done" means.
- From the rest it carries only one line per main folder, so the AI opens the one it is going to touch.
- If there is a `CLAUDE.md` that does not import `AGENTS.md`, it offers to add the line.
- AGENTS.md is generated. Tools load it on their own, and this way it never contradicts the documents.
- It writes only between its markers. The rest of the file belongs to the person. With incomplete or repeated markers it writes nothing.
- A possible secret prevents generating. Other problems only warn.

## Acceptance criteria

- The person's text in `AGENTS.md` stays the same after generating.
- Generating twice in a row does not change the file.
- No environment variable shows a value.
