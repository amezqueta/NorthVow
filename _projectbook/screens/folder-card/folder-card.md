---
description: Everything in a folder, without leaving the map
---

# Folder card

It shows, in this order, its designs, its images, its text and what it contains. Of what the AI has proposed about it, only an excerpt appears at the top. Clicking it opens the review in a pane beside, right at that note.

- When editing, only the description and the text are visible. Projectbook writes the metadata and the index.
- If the file changes on disk while it is being edited, it asks before saving.
- While writing, `[[` offers the documents and `{{` the variables. What is chosen is left as a normal Markdown link or as a citation. In the premises, the rules and the answers to questions only variables are offered.
- Below the text it says which documents link to it, with the phrase that does, and which ones name it without a link. The link can be added right there. The indexes do not count.
- A value written by hand that is already a variable is pointed out, and one click turns it into its citation. A number only counts with its unit beside it.
- Images are uploaded, pasted or requested from the AI as a sketch. The sketch is seen before saving it.
- Its [designs](../design/design.md) appear above the images and open beside. On the map, a design is the picture of a folder without images.
- Renaming or moving a folder fixes the links that pointed to it.
- What is removed goes to `_projectbook/.cache/trash` and is recovered by hand.
- The main folders come from a template for a game, a website or a tool, and are changed freely. In a website or a tool, who it is for goes in Personas, with one folder per persona.

## How it will look

![A folder open next to the map](folder-card.png)
