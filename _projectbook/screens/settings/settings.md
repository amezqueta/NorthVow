---
description: Choose the language the AI talks in, the animations, the AI server and what it can read
---

# Settings

They are saved on this computer, for each project.

## Language

The person chooses the language the AI talks to them in, from a list where each language is written in its own words. At first it is the one they write in.

- It covers the chat, the questions with their answers to choose, and the findings and explanations of a review.
- It does not change the documents, which are always written in English, nor the interface.
- It is saved on choosing it and applies from the next answer on. What was already said stays as it is.

## Animations

They follow reduced motion in the system. The person can turn them on or off here, and the choice overrides the system. It is applied and saved on choosing it.

## Server

The address, the model and the key of the AI server are chosen here and saved on this computer for each project. The key is stored in `.cache`, outside Git, and is never shown again.

- What is chosen here goes before the environment variables, all of it at once: the key of one server is never sent to another. Changing to another server removes the key.
- Saving checks whether the server answers. If it does not, it stays saved and says why.
- Without a model, the first one the server offers is used. With a key the model is required.
- One button goes back to the default server.

## What the AI can read

- **Only the project book:** the documents of `_projectbook`. It is how every project starts.
- **Also these folders:** the ones the person chooses, from the first two levels of the project.
- **The whole project:** every folder.

- It only reads the code, never changes it. The app itself enforces it, on the real path of each file: what is said to the model is not a limit.
- It never leaves the project folder, not even through a link. It never reads what starts with a dot, such as `.env`, nor files of keys, dependencies or what is generated.
- A line that looks like a password or a key is hidden before it is sent. No check finds them all.
- Reading more asks for confirmation, and says that it takes longer, that a small model makes more mistakes and where the code goes. Reading less is applied at once.
- With the AI outside this computer, the person agrees to send the code to that address. If the address changes, the AI goes back to reading only the project book until they agree again.
- Reading less leaves the notes about that code marked as possibly out of date.

## Acceptance criteria

- A file out of what was chosen is not read even if the model asks for its exact path.

## How it will look

[Design of Settings](settings.html)
