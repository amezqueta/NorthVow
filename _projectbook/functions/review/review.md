---
description: The AI reviews each change and the whole project, and what waits for a decision is seen in one list
---

# Review

Four seconds after the last change, the AI compares what is new with the rest of the project. It starts with the documents that cite the changed variable and the linked ones, and goes on with the others. What it finds is a conflict, something that would also have to change, or a point of friction. Blocks with the same `shared-block` name are compared by structure without the AI, right after the change and before it runs, ignoring texts and the active element, and only between designs that show the same view or state, which are the ones made for the same size; a difference arrives as a finding with a change proposed in each design that holds the block, and shows up even with the AI server off. That change is decided in the editor of the design: it makes the block like the version edited last, or that version like the others, and keeps its texts and its active element. Discarding it leaves the block as it is until one of the two changes.

Each review runs in the background and arrives in this list with no thread and no tab of its own; one that finds nothing adds nothing. Pressing a finding opens its thread in the [chat](../chat/chat.md), marked in violet until its findings are decided. Once all its findings are decided it is resolved, and its tab closes when the person leaves it. Each finding is in its message with the change it proposes. It is accepted, rejected or left for later, which takes it to [Questions](../questions/questions.md). The AI withdraws a finding it sees as not real and it leaves the thread without waiting for a decision.

**Review**, in the menu with the number of what waits, lists at a glance everything that waits for a decision: one block per thread, the ones with a conflict first, one with the designs proposed, and one with the shared blocks that differ. Pressing something opens its thread in the chat, right at it, or the design in its editor. It is only a list: deciding and talking happen there, in one place.

"Talk it over" makes the thread go on about that finding: the person asks before deciding or says what to change, and the change that waits is replaced by the new one.

When a document changes, the findings that are still true stay in the thread that told them, and the ones that are no longer true leave it. A pending proposal whose text the change touched is rewritten to match what the document says now. What the person accepts is not raised again by a later review; the AI already took it into account. A rejected finding stays down too, unless a new change touches what it covers and the finding still holds. Taking back an accepted change brings its finding back to what waits, and the review that follows does not raise it again.

Changes made outside the web app also count: they are looked at when coming back to it. If the project has personas, each review checks friction against every persona and names the one it affects. Only the general review counts a change as reviewed: the others do not look for what it leaves behind. The thread explains what it finds in the language chosen in [Settings](../../screens/settings/settings.md). The text it proposes for the documents is in English.

## Reviewing the whole project

"Review the whole project", in Review, looks at all documents. If they do not fit in the model together, they are compared in parts. Before reviewing the whole project, the person chooses one reviewer: all at once would be too many findings and, with a local model, too long a wait. Each review runs as a thread with that reviewer.

**General** looks for contradictions, what was left behind and friction. **One of the personas** goes through the product in their shoes and speaks in the first person. The list comes from the folders inside Personas; one with nothing written cannot be chosen.

**Technical** looks for what is hard to build, what can fail and what is left to define. What has no document to change is a [question](../questions/questions.md), not a proposal. **Skeptic** says why it would fail and what is superfluous.

If the AI can read the code, chosen in [Settings](../../screens/settings/settings.md), these reviews use it. **General** says where the documents and the code disagree, quoting both. The proposed change is always in the document; if the code is what is wrong, the thread says so. **Technical** says what in the code puts at risk something the documents promise.

The personas and Skeptic do not see the code. The review of each change does not use it either, because the code always trails a document that just changed. A review makes at most 12 calls for the code, starting with what the documents mention. The [AI bar](../../screens/status-bar/status-bar.md) says how many files it read.

Retrying a whole-project review repeats it with the same reviewer, in its own thread.

## Acceptance criteria

- A finding that quotes paths or texts that do not exist is not shown as true. One about the code is not shown at all without a line that is in it.
- With the AI server off, changes stay saved and are reviewed when it returns.

## How it will look

[Design of Review](review.html)

[The thread list](../chat/threads.html)