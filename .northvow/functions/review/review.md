---
description: The AI reviews each change and looks for conflicts and for what has been left behind
---

# Change review

Four seconds after the last change, the AI compares what is new with the rest of the project. It starts with the documents that cite the changed variable and the linked ones, and goes on with the others. What it finds is a conflict, something that would also have to change, or a point of friction.

- Changes made outside the web app also count: they are looked at when coming back to it.
- "Review the whole project" compares all documents against each other. If they do not fit in the model together, they are compared in parts.
- Nothing changes until the person accepts it. Each proposal shows which line it removes and which it adds, and its quotes open the exact phrase beside it.
- Before deciding, the person can ask the AI in the proposal itself: there are three ready-made questions depending on the type of note and a box to write another one or say how they want it.
- The answer can bring another solution, which is accepted instead of the initial one. The conversation goes away with the proposal.
- A proposal is applied whole or not at all. If the text has changed in the meantime, the note says so and nothing is touched.
- Rejecting means it is not a problem. It does not come up again, not even in other words, while the phrases it quoted stay the same.
- If it is a problem but the person does not know what to do yet, the note is left as a question and moves to [Questions](../questions/questions.md).
- What the person accepts is not reviewed again. The AI already took it into account when proposing it.

## How it will look

![A conflict, what was asked and another solution](review.png)

## Acceptance criteria

- A note that quotes paths or texts that do not exist is not shown as true.
- With the AI server off, changes stay saved and are reviewed when it returns.
