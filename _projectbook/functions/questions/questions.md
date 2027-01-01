---
description: The doubts the AI has, outside the documents, each with suggested answers
---

# Questions

A doubt is not part of the project, so it is stored in `_projectbook/.cache/` and reaches neither the documents nor `AGENTS.md`.

The AI writes every question. It comes from a finding of a [review](../review/review.md) the person does not know how to resolve yet, from a [chat](../chat/chat.md) question they left unanswered, or from what it asked about a proposal of a [design](../../screens/design/design.md) that was accepted without answering. A new project starts with an interview: the AI asks one question at a time to define its bases. Each one carries {{question.answers}} suggested answers, with the one it recommends first.

Questions are seen as a list of cards, one open at a time. Each one says what depends on it and shows its answers in full view, and below them what the chosen one changes in its document. The AI says whether a question blocks the start: only when building without the answer would mean redoing work or going against the documents. The person changes it with one click. The ones that block go first, and [Hand off to the AI](../handoff/handoff.md) says so.

Answering writes the text in the document the AI chose, in the place of the phrase that was in doubt if there is one, and the question disappears. If writing fails, it stays in the list. Answering a question from a design proposal redoes that proposal. The person can write their own answer: as in the chat, the AI words it for the document. If the AI is off, the person writes it in English. The question and its answers are in the language chosen in [Settings](../../screens/settings/settings.md). What gets written is in English and is seen before writing it.

The design is redone from how it is now, and the result waits in its editor as one more proposal. It waits its turn if the AI is busy. Questions shows it while it is prepared, links to it when it is ready and, if it fails, lets the person try again. Taking the answer back stops it.

"Ask the AI" opens a conversation about that question in the chat, where the AI explains each answer. Going back to it continues the same conversation. If the question comes from a review finding, that conversation is the thread of the review. If the person accepts there what the AI proposes, the question is answered. A question that comes from a review finding resolves with it: accepting the finding writes its change and answers the question, rejecting it removes the question without answering.

A question can be removed without answering. The last answer or removal can be undone while its document stays the same. What the AI asks in the chat only to go on talking does not stay as a question. A question the AI cannot ground in a folder, a document or a design is removed instead of asked, because its findings stay in the review.

## How it will look

[Design of Questions](questions.html)
