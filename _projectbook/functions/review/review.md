---
description: The AI reviews each change and looks for conflicts and for what has been left behind
---

# Change review

Four seconds after the last change, the AI compares what is new with the rest of the project. It starts with the documents that cite the changed variable and the linked ones, and goes on with the others. What it finds is a conflict, something that would also have to change, or a point of friction.

- Changes made outside the web app also count: they are looked at when coming back to it.
- It explains what it finds in the language chosen in [Settings](../../screens/settings/settings.md). The text it proposes for the documents is in English.
- "Review the whole project" looks at all documents. If they do not fit in the model together, they are compared in parts.
- If the project has personas, it looks for friction against each one and says which one it affects.
- Before reviewing the whole project, the person chooses who does it. Only one per review: all at once would be too many notes and, with a local model, too long a wait.
  - **General:** contradictions, what was left behind and friction, as in the review of each change.
  - **One of the personas:** goes through the product in their shoes and speaks in the first person. The list comes from the folders inside Personas; one with nothing written cannot be chosen.
  - **Technical:** what is hard to build, what can fail and what is left to define. What has no document to change is a [question](../questions/questions.md), not a note, unless it is about the code.
  - **Skeptic:** why it would fail and what is superfluous.
- If the AI can read the code, chosen in [Settings](../../screens/settings/settings.md), the reviews of the whole project use it:
  - **General** says where the documents and the code disagree, quoting both. The change it proposes is always in the document; if the code is what is wrong, the note says so.
  - **Technical** says what in the code puts at risk something the documents promise.
  - The personas and Skeptic do not see it: whoever uses the product does not either.
  - The review of each change does not use it, because the code is always behind a document that has just changed.
  - It makes at most 12 calls for the code, starting with what the documents mention. The AI bar says how many files it read.
- Each note says who raised it, and the list can be filtered by that. What was proposed in the chat says "Chat".
- A review only replaces the notes of its own reviewer. The others stay until the person decides on them.
- Only the general review counts a change as reviewed: the others do not look for what it leaves behind.
- Retrying a review of the whole project repeats it with the same reviewer.
- Nothing changes until the person accepts it. Each proposal shows which line it removes and which it adds, and its quotes open the exact phrase beside it.
- The buttons to decide go right under the change they act on, and each one says what it does: "Accept" writes the change in its document, "Reject" leaves everything as it is and "Decide later" moves the note to [Questions](../questions/questions.md).
- Accepting only changes documents. If the change asks for something the product may not do yet, the note says that it still has to be built.
- The last acceptance can be undone while its documents stay the same, and the note comes back to the list.
- To have it another way, the person tells the AI in the proposal itself what to change. Each new version keeps what the earlier ones brought, also in other documents, so accepting the last one writes everything asked for. A part goes away only if the person no longer wants it or asks for another way to solve it.
- Choosing a version shows its change, and that is the one that is accepted. The newest comes first and is the one chosen. It also works with a proposed rule.
- The same box is for asking before deciding, with three ready-made questions depending on the type of note.
- If the AI answers with a question, it offers answers to choose from, as in the [chat](../chat/chat.md).
- The conversation goes away with the proposal.
- A proposal is applied whole or not at all. If the text has changed in the meantime, the note says so and nothing is touched.
- Rejecting means it is not a problem. It does not come up again, not even in other words, while the phrases it quoted stay the same.
- "Decide later" is for a problem the person does not know how to solve yet. The AI prepares answers to choose from.
- What the person accepts is not reviewed again. The AI already took it into account when proposing it.

## How it will look

[Design of Change review](review.html)

## Acceptance criteria

- A note that quotes paths or texts that do not exist is not shown as true. One about the code is not shown at all without a line that is in it.
- With the AI server off, changes stay saved and are reviewed when it returns.
