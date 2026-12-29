---
description: "Talk with the AI: it critiques, interviews and proposes changes"
---

# AI chat

- It uses an OpenAI-compatible server: by default {{llm.url}} with the first model it offers. Another server and another model can be chosen.
- A server that asks for a key also needs the model to be chosen. It is never replaced by another one, because each call may cost money.
- It answers in the language chosen in [Settings](../../screens/settings/settings.md) or, if none is chosen, in the one the person writes in. What it proposes for the documents is in English.
- When it asks something, it offers two to five answers to choose from, with the one it recommends first. Choosing one sends it, and the person can always write another.
- It keeps the context of the whole conversation. It can be restarted, or a subsection can be opened.
- If the person leaves or restarts a conversation without answering what the AI asked, the question goes to [Questions](../questions/questions.md). If they answer it later in the chat, it is removed from there.
- A question from [Questions](../questions/questions.md) can be talked over here. Accepting what the AI proposes in that conversation answers it.
- It only reads and proposes inside `_projectbook`. The proposals of a conversation are accepted in the chat itself or in Review.
- It stores the conversations in `_projectbook/.cache/`.
- The chat does not write to the documents. It leaves proposals that the person accepts or rejects.
- The changes of one conversation to the same file are decided together. Some depend on others.
- It checks each decision against every persona of the project and says which one it fails.
- A rule is proposed separately. If there is already one on the same topic, the new one replaces it.
- What it proposes says only what the product is like. Opinions and explanations stay in the chat.

## Acceptance criteria

- With the server down, it says so and the message can be retried without writing it again.
- If the model asks without valid options, they are requested once more. If they do not arrive within 20 seconds, the question stays and is answered by writing.
- If the conversation does not fit in the context, it says so, without silently trimming it.
- The key never appears on screen, in the log or in the documents.
