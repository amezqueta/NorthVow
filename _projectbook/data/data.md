---
description: What _projectbook stores and in what format
---

# Data

Everything is files inside `_projectbook`.

The premises are in `project.md`. The name is the title and each part has its section, with fixed titles. Sections added by hand are kept. `rules.md` has one entry per rule, its `##` title and `- Field: value` fields. What is not a field is kept as a note. `variables.json` has `{id, key, value, type, unit, description}` for each one. They are cited with the key between double braces. The `env` type is an environment variable, with only its name.

The document of each folder is `<folder>/<folder>.md`, with its images beside it. There can be other loose `.md` files. A design is `<folder>/<name>.html`, linked from the document of its folder. Each of its sections is marked with `data-section` and its name. It carries its own styles and links to `design.css`, the look shared by all designs, at the root because it belongs to no folder. Its colors and type are the variables of `:root`.

Inside documents, tags mark literal content: `<!--prompt-->` ... `<!--/prompt-->` is used verbatim by the product, such as a personality prompt; `<!--default-->` ... `<!--/default-->` is a value that is only the default, editable by the person. [Hand off to the AI](../functions/handoff/handoff.md) warns of a tag without its pair.

`README.md` says what the folder is to whoever finds it without knowing Projectbook. It is created with the project and appears neither on the map nor in `AGENTS.md`. `.cache/` has the conversations, proposals, designs not accepted yet, unanswered questions, settings, log and trash of this machine, outside Git. Together with `README.md`, it is the only thing that is not part of the project.

The underscore puts the folder at the top of the project and, unlike a dot, does not hide it. A project that still has `.northvow`, the old name, opens the same and keeps it until the person renames it. If both exist, `_projectbook` is used.

`AGENTS.md` is generated in the folder of the project, beside `_projectbook`. `projects.json` is the list of recent projects with their path, name and port. It belongs to the person and not to a project, so it lives in `%APPDATA%\Projectbook` on Windows and in `~/.config/projectbook` elsewhere.

## How it is written

There are two metadata fields: `description`, one sentence, always, and `cover`, the map image, if there are several. What can be computed is not written. Indexes are generated. The document of each folder lists its direct children with their description. Projectbook writes it so it never falls behind, and its order is the order of the map.

Everything written is the reality of the project. There are no sections for decisions, doubts, history or pending items: if something changes, the sentence is fixed. The last write wins, with a warning first if the file changed. Conflicts between people are resolved with Git.

## Acceptance criteria

- Reading and saving without changes leaves the same content, with its CRLF or LF line endings.
- Missing files are treated as empty. Only `project.md` is needed.
- A `##` inside a code block does not open a section.
