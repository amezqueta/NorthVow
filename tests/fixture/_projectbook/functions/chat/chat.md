---
description: "Talk with the AI: it critiques, interviews and proposes changes"
---

# AI chat

- It uses an OpenAI-compatible server: by default {{llm.url}} with the model {{llm.model}}. If the server does not have it, the first one it offers is used.
- It keeps the context of the whole conversation. It can be restarted, or a subsection can be opened.
- It only reads and proposes inside `_projectbook`. The proposals of a conversation are accepted in the chat itself or in Review.
- It stores the conversations in `_projectbook/.cache/`.
- The chat does not write to the documents. It leaves proposals that the person accepts or rejects.
- The changes of one conversation to the same file are decided together. Some depend on others.
- A rule is proposed separately. If there is already one on the same topic, the new one replaces it.
- What it proposes says only what the product is like. Opinions and explanations stay in the chat.

## Acceptance criteria

- With the server down, it says so and the message can be retried without writing it again.
- If the conversation does not fit in the context, it says so, without silently trimming it.
