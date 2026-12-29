---
description: What _projectbook stores and in what format
---

# Data

Everything is files inside `_projectbook`:

- `project.md`: the premises. The name is the title and each part has its section, with fixed titles. Sections added by hand are kept.
- `<folder>/<folder>.md`: the document of each folder, with its images beside it. There can be other loose `.md` files.
- `rules.md`: one `## rule` entry with `- Field: value` fields. What is not a field is kept as a note.
- `variables.json`: `{id, key, value, type, unit, description}`. They are cited with the key between double braces. The `env` type is an environment variable, with only its name.
- `.cache/`: conversations, proposals, unanswered questions, log and trash of this machine, outside Git. It is the only thing that is not part of the project.

When they are written:

- There are two metadata fields. `description`, one sentence, always. `cover`, the map image, if there are several. What can be computed is not written.
- Indexes are generated. The document of each folder lists its direct children with their description. Projectbook writes it so it never falls behind, and its order is the order of the map.
- Everything written is the reality of the project. There are no sections for decisions, doubts, history or pending items: if something changes, the sentence is fixed.
- The last write wins, with a warning first if the file changed. Conflicts between people are resolved with Git.

## Acceptance criteria

- Reading and saving without changes leaves the same content, with its CRLF or LF line endings.
- Missing files are treated as empty. Only `project.md` is needed.
- A `##` inside a code block does not open a section.
