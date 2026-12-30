---
description: "Talk with the AI: it critiques, interviews and proposes changes"
---

# AI chat

- It uses an OpenAI-compatible server: by default {{llm.url}} with the first model it offers. Another server and another model can be chosen in [Settings](../../screens/settings/settings.md).
- A server that asks for a key also needs the model to be chosen. It is never replaced by another one, because each call may cost money.
- It answers in the language chosen in [Settings](../../screens/settings/settings.md) or, if none is chosen, in the one the person writes in. What it proposes for the documents is in English.
- When it asks something, it offers two to five answers to choose from, with the one it recommends first and marked as such. They stay inside its message. Choosing one sends it, and the person can always write another.
- The chat holds several threads. A narrow bar at its left has one mark per thread, the most recent first: the open one is outlined and the ones with something to decide are violet. From there a new one is created.
- That bar expands to show the title, the personality and the date of each thread, and how many decisions it has waiting. In a narrow chat it opens over the conversation.
- A thread can be restarted from the expanded bar. Its messages are deleted.
- Its header says which server and which model answer.
- Each thread keeps its own context and runs with one personality chosen from [Personalities](personalities/personalities.md).
- If the person leaves or restarts a conversation without answering what the AI asked, the question goes to [Questions](../questions/questions.md). If they answer it later in the chat, it is removed from there.
- A question from [Questions](../questions/questions.md) can be talked over here. Accepting what the AI proposes in that conversation answers it.
- It only proposes inside `_projectbook`. It reads the code only if the person allows it in [Settings](../../screens/settings/settings.md), and never changes it. Each proposal is shown inside the message that made it, with the file it changes and what it will say. It is accepted there or in Review, and the chat says how many decisions are waiting.
- It stores the conversations in `_projectbook/.cache/`.
- The chat does not write to the documents. It leaves proposals that the person accepts or rejects.
- A proposal exists only when there is a change to accept. If an answer says it proposed something and did not, the AI is asked at once to propose it. If nothing is left to accept even so, the answer says it.
- In each turn the AI knows which of its proposals still wait and which were accepted or rejected.
- The changes of one conversation to the same file are decided together. Some depend on others.
- It checks each decision against every persona of the project and says which one it fails.
- A rule is proposed separately. If there is already one on the same topic, the new one replaces it. Proposing it again in the same thread, with another reason, changes the one that waits.
- What it proposes says only what the product is like. Opinions and explanations stay in the chat.

## Acceptance criteria

- With the server down, it says so and the message can be retried without writing it again.
- If the model asks without valid options, they are requested once more. If they do not arrive within 20 seconds, the question stays and is answered by writing.
- If the conversation does not fit in the context, it says so, without silently trimming it.
- The key never appears on screen, in the log or in the documents.

## How it will look

[Design of AI chat](chat.html)

## Index

- [Personalities](personalities/personalities.md): The characters a chat thread runs with, one file per personality
