---
description: "Talk with the AI: it critiques, interviews and proposes changes"
---

# AI chat

It uses an OpenAI-compatible server: by default {{llm.url}} with the first model it offers. Another server and another model can be chosen in [Settings](../../screens/settings/settings.md). A server that asks for a key also needs the model to be chosen. It is never replaced by another one, because each call may cost money.

It answers in the language chosen in [Settings](../../screens/settings/settings.md) or, if none is chosen, in the one the person writes in. What it proposes for the documents is in English. When it asks something, it offers {{question.answers}} answers to choose from, with the one it recommends first and marked as such. They appear as chips above the composer; choosing one sends it, and the person can always write another. Once answered, they stay in the message that asked, with the chosen one marked. Everything the chat offers to say appears as the same chips in the same place: the answers to a question, what is usually asked about a finding being talked over and, in an empty thread, ways to start. Only a question has a recommended one.

While the AI answers, the conversation is busy: the composer shows a loading icon in place of Send until there is something written, and a button to stop it, matching the state of the [AI bar](../../screens/status-bar/status-bar.md). The text already written stays editable. Sending while the AI answers queues the message: the thread marks it as queued, and it is sent when the AI is free, in the order they were queued. It can be stopped before it is sent, and what it says goes back to the composer. If one cannot be sent, the ones after it in its thread wait for it. The location it travels with — the view, folder and panes open when it was queued — travels as it was then, not as it is when it is sent. One status strip above the composer shows everything the thread is waiting for at once: that the AI is answering, the messages queued, and the decisions the person has not made. Pressing the decisions goes to the first one in the conversation and, pressed again, to the next. The ones of an answer still being written count once it finishes, because until then there is nothing to see. The strip is hidden when nothing waits. Accepting a proposal acts right away, whether the AI answers or not.

It checks each decision against every persona of the project and says which one it fails. What it proposes says only what the product is like. Opinions and explanations stay in the chat. The conversations are stored in `_projectbook/.cache/`.

## Threads

The chat holds several threads. It opens in the thread list, the most recent first, with one entry per thread showing its title, personality, date and how many decisions wait, the ones with something to decide marked in violet. A filter shows all threads or only the ones waiting for a decision, and a sort orders by recent, oldest or most waiting; the browser remembers both. Each entry also shows a small icon of where the thread comes from — [Review](../review/review.md) or [Questions](../questions/questions.md); a thread created in the chat has none. The thread of a review is in the list once it is opened from Review. A new thread is created from the list or from the plus button of the tabs, and it starts with all the documents like any thread from the list. Its empty conversation shows buttons for what is usually asked of all of them: what is missing or unfinished, where the documents contradict each other, which decisions fail a persona, and a folder reordering that splits what can be split. Choosing one sends it.

Choosing an entry opens it as a tab. Opening a thread from [Review](../review/review.md) or [Questions](../questions/questions.md) scrolls the conversation to the message it was opened for, and marks it briefly. Tabs sit at the top of the conversation and switch between the open threads; each tab shows the same origin icon as its entry, in the same color. A back button returns to the list. Any number of tabs stays open, and none closes itself except a review thread once all its findings are decided: it closes when the person leaves it, so what they just accepted can still be undone. A review thread with everything decided shows "Resolved" in the list and grey in its tab. Middle-clicking a tab closes it. Right-clicking a tab offers to close it, close the others, or close the tabs to its left or right. A plus button at the end of the tabs starts a new thread with the same flow the list uses, open as the tab being worked on. Each tab keeps what is being written in it, and the open tabs are still there after reloading. The model answers one thread at a time.

The header says which server and which model answer. In a conversation it also says its title and its personality. Each thread keeps its own context and runs with one personality chosen from [Personalities](personalities/personalities.md), or its reviewer in a review thread. The empty thread and every conversation header show the personality selector, Standard first; what is chosen in the empty thread starts it with that personality, and a change applies from the next message, so it can be changed while the thread goes on. In the thread of a review the selector starts with its reviewer. The prepared **Critique** message opens a new thread that runs with [Critic](personalities/critic.md). The reasoning effort is chosen per thread in its header, shown only when the model that answers supports it, and it applies from the next message on. It offers the levels that model admits, with the option of not reasoning where the model allows it, and until the person chooses one the model reasons as it comes.

A question from [Questions](../questions/questions.md) can be talked over here. Accepting what the AI proposes in that conversation answers it.

If the person closes the tab of a conversation or deletes it without answering what the AI asked, the question goes to [Questions](../questions/questions.md). If they answer it later in the chat, it is removed from there. A thread is deleted from its entry in the list, with the whole conversation. It asks first, because it cannot be undone. What it proposed still waits, in a thread of its own.

## What goes with a message

In each turn the app tells the AI where the person is: the current view, the open folder and the document or design open in a pane. Only their names and paths travel, and they are not stored in the conversation. If what is chosen in context looks wrong to the AI, it says so before answering and asks what was meant to be chosen. It never draws in the open design what was asked for another one.

The person attaches images by pasting or picking them, and the images of the folder open in a pane can be sent with a message. A message carries up to six, which are reduced if they are large. They travel to the model with it and stay with the conversation in `_projectbook/.cache/`; deleting the thread deletes them. The person can ask that an attached image become a design: the AI proposes it in the design editor. Images are not written into the documents: only what the image becomes is proposed.

The person marks a passage of the document or design open in a pane and it attaches to the composer like an image, with its path. It travels to the model with the message and stays with the conversation. In a document, a button appears next to the selected text; in a design, it is among the tools of the chosen element. A message carries up to ten passages of up to 6000 characters.

## Proposals

The chat does not write to the documents. It leaves proposals that the person accepts or rejects, and it only proposes inside `_projectbook`. It reads the code only if the person allows it in [Settings](../../screens/settings/settings.md), and never changes it. Each proposal is shown inside the message that made it, with the file it changes and what it will say. Its card shows the text in three views — Change, Result, Before — switched by tabs joined to the text, with Change first and active by default. Result is the text after the change, and is what accepting applies. While the change waits, each changed block there can be edited in its own field, resized to show more, or left as it was from the control that appears over the block. What the person writes there is kept, and the card can go back to what was proposed. Once accepted, it is reviewed like any change of theirs. A change to a variable writes its new value when it is accepted. Change shows only what changed: the changed lines with the changed words marked, and the unchanged lines collapsed. Before is the text as it was. It is accepted there, and the chat says how many decisions are waiting. An accepted change is taken back only from its proposal card; no notice outside it reports the change. The card stays in its message, marked as resolved. If the document has changed since, only that change is taken out, and if its words are no longer there, the card says so and nothing is touched. The last 40 can be undone, also after closing the app.

A proposal exists only when there is a change to accept. If an answer says it proposed something and did not, the AI is asked at once to propose it. A change written in the answer instead of proposed is taken out of it and proposed, so it is always seen with its comparison. If it still proposes nothing, the answer says it left no change to accept, also when earlier proposals of the thread wait and the answer announces another one. A change to a document that takes away most of its lines is only proposed if the person asked to remove them, and its card says how many go away. Otherwise the AI has to change only the fragment that changes. In each turn the AI knows which of its proposals still wait and which were accepted or rejected.

The changes of one conversation to the same file are decided together. Some depend on others. A new proposal that makes an earlier waiting one unnecessary — a rewrite of the same passage, or a rule on the same topic — takes it out of what waits, and only the latest one is decided. A rule is proposed separately. If there is already one on the same topic, the new one replaces it. Proposing it again in the same thread, with another reason, changes the one that waits.

The AI also proposes another name for a file in its same folder: a loose document, a design or an image. Its card always shows a warning with what the rename reaches: the documents whose links are fixed and every place that names it without a link, which the card lists and can fix in the same accepted change. Accepting it opens a [modal](../../screens/modal.html) with the same warning that asks for confirmation, because a name can be used from places Projectbook does not change, such as the code. The links, the waiting proposals and the open panes follow the file, and undoing it brings back its name and what the documents said. If the new name is taken, or the file has something unsaved in a pane, nothing is renamed and the card says why. Folders, the document of each folder and the files with a fixed name are out of its reach: the person renames a folder from its [card](../../screens/folder-card/folder-card.md).

It also draws and changes [designs](../../screens/design/design.md). A design it proposes opens in its editor beside, with the changes in view, and is accepted there. With something unsaved in a pane it does not open by itself: its message leads to it.

A change to the design open in the editor is also asked for here. Above the message it says which design it is and, if something is chosen or a proposal is in view, that only that changes; it follows what the person chooses in the editor. The AI draws from what is seen there, with what is not saved yet, or answers without drawing if it is only asked.

## Acceptance criteria

- With the server down, it says so and the message can be retried without writing it again.
- If the model asks without valid options, they are requested once more. If they do not arrive within 20 seconds, the question stays and is answered by writing.
- If the conversation does not fit in the context, it says so, without silently trimming it.
- If the chosen model does not accept images, the chat says so and keeps the text and the images to send or rewrite. The images of earlier messages do not stop the conversation: that model receives only their names.
- The key never appears on screen, in the log or in the documents.

## How it will look

[The thread list](threads.html)

[The conversation](chat.html)

[An empty thread](new.html)

## Index

- [Personalities](personalities/personalities.md): The characters a chat thread runs with, one file per personality
