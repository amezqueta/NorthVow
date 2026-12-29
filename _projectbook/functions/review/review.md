---
description: The AI reviews each change and looks for conflicts and for what has been left behind
---

# Change review

Four seconds after the last change, the AI compares what is new with the rest of the project. It starts with the documents that cite the changed variable and the linked ones, and goes on with the others. What it finds is a conflict, something that would also have to change, or a point of friction.

- Changes made outside the web app also count: they are looked at when coming back to it.
- It explains what it finds in the language chosen in [Settings](../../screens/settings/settings.md). The text it proposes for the documents is in English.
- "Review the whole project" compares all documents against each other. If they do not fit in the model together, they are compared in parts.
- If the project has personas, it looks for friction against each one and says which one it affects.
- Nothing changes until the person accepts it. Each proposal shows which line it removes and which it adds, and its quotes open the exact phrase beside it.
- The buttons to decide go right under the change they act on, and each one says what it does: "Accept" writes the change in its document, "Reject" leaves everything as it is and "Decide later" moves the note to [Questions](../questions/questions.md).
- Accepting only changes documents. If the change asks for something the product may not do yet, the note says that it still has to be built.
- The last acceptance can be undone while its documents stay the same, and the note comes back to the list.
- To have it another way, the person tells the AI in the proposal itself what to change. The new version takes the place of the change, to be accepted or rejected there, and the earlier ones can be seen again. It also works with a proposed rule.
- The same box is for asking before deciding, with three ready-made questions depending on the type of note.
- If the AI answers with a question, it offers answers to choose from, as in the [chat](../chat/chat.md).
- The conversation goes away with the proposal.
- A proposal is applied whole or not at all. If the text has changed in the meantime, the note says so and nothing is touched.
- Rejecting means it is not a problem. It does not come up again, not even in other words, while the phrases it quoted stay the same.
- "Decide later" is for a problem the person does not know how to solve yet. The AI prepares answers to choose from.
- What the person accepts is not reviewed again. The AI already took it into account when proposing it.

## How it will look

![A conflict, what was asked and another solution](review.png)

## Acceptance criteria

- A note that quotes paths or texts that do not exist is not shown as true.
- With the AI server off, changes stay saved and are reviewed when it returns.
