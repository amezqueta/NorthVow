---
description: "Talk with the AI: it critiques, interviews and proposes changes"
---

# AI chat

- It uses an OpenAI-compatible server: by default {{llm.url}} with the first model it offers. Another server and another model can be chosen.
- A server that asks for a key also needs the model to be chosen. It is never replaced by another one, because each call may cost money.
- It answers in the language the person writes in. What it proposes for the documents is in the language of the documents.
- It keeps the context of the whole conversation. It can be restarted, or a subsection can be opened.
- It only reads and proposes inside `.northvow`. The proposals of a conversation are accepted in the chat itself or in Review.
- It stores the conversations in `.northvow/.cache/`.
- The chat does not write to the documents. It leaves proposals that the person accepts or rejects.
- The changes of one conversation to the same file are decided together. Some depend on others.
- A rule is proposed separately. If there is already one on the same topic, the new one replaces it.
- What it proposes says only what the product is like. Opinions and explanations stay in the chat.

## Acceptance criteria

- With the server down, it says so and the message can be retried without writing it again.
- If the conversation does not fit in the context, it says so, without silently trimming it.
- The key never appears on screen, in the log or in the documents.
