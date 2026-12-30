<div align="center">

# Projectbook

### Your AI builds fast. It also forgets everything.

Projectbook asks the questions you skipped, remembers what you decided, and tells your coding AI.

[![CI](https://github.com/amezqueta/_projectbook/actions/workflows/ci.yml/badge.svg)](https://github.com/amezqueta/_projectbook/actions/workflows/ci.yml)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSE)

[Get started](#getting-started) · [See it](#what-it-does) · [Connect an AI](#the-ai) · [Questions](#frequently-asked-questions)

![A game on the map: its folders, its designs and two documents that contradict each other](docs/map.png)

</div>

## Why

You decide something in a chat, change your mind in another one, and your coding AI builds the version nobody wanted. The decisions are there, but in no place where you can see them together.

Projectbook is a local web app where everything about a **game, a website or a tool** lives in a single place before you build it:

- **You see it.** The whole project is a map, and what is empty or contradicts itself stands out.
- **It pushes back.** The AI questions your decisions and proposes changes. You accept or reject each one.
- **Your coding AI reads it.** A short `AGENTS.md` tells it what you decided and where the rest is.
- **It is yours.** Plain files in a `_projectbook` folder of your project. No account and no database: it travels with Git and you can edit it by hand.

## Getting started

**On Windows,** without a terminal: download the project with **Code → Download ZIP**, extract all of it and double-click `Projectbook.bat`. It gets what is missing, starts Projectbook and opens the browser. The first time takes a few minutes and needs internet.

**With a terminal,** on any system, with [Node](https://nodejs.org) 22.17 or later and Git:

```sh
git clone https://github.com/amezqueta/_projectbook.git projectbook
cd projectbook
npm install
npm run dev
```

Then open http://localhost:5273.

You will see Projectbook's own project, which is a good example to look around in.

To open your project, click the name at the top left and choose **Open folder…** It opens in a new tab, and from then on it is in that same menu. It does not need a `_projectbook` folder yet: Projectbook helps you create it.

To start always with your project, copy [.env.example](.env.example) as `.env` and set `PROJECTBOOK_ROOT` to its folder.

For the compiled version: `npm run build` and then `npm start`.

## What it does

### Think it through with an AI that does not just agree

Ask, and it answers with your own documents in hand. When something is yours to decide, it gives you the answers to choose from, the recommended one first. What it proposes is accepted in the conversation itself, and can be undone there.

![A question in the chat, with a change to accept and three answers to choose from](docs/chat.png)

### Find out what clashes before it gets built

Every change you make is reviewed. The AI warns about what contradicts something else, or proposes what would also have to change, with the exact phrases it leans on. You can also have the whole project reviewed by one of your personas, an engineer or a skeptic. Nothing changes until you accept it.

![A conflict between two documents, open in its thread of the chat](docs/review.png)

### Design the screens beside the decisions

Say how a screen should look and the AI draws it as a real page. Drag and resize things by hand, see it at any width and height, or choose one part and ask for a change in the chat. Each proposal shows what it adds and what it removes.

![A design with a proposal of the AI waiting to be accepted](docs/design.png)

### Keep one look

**Style** gathers all the designs with the colors and type they share. Change a color there and it changes in all of them. A design that goes its own way is marked.

![All the designs of the project, with the colors and type they share](docs/style.png)

### And then, hand it off

**Hand off to the AI** writes `AGENTS.md` at the root of your project: the goal, the rules, the look and where each thing is explained. Claude Code, Codex, Cursor and other coding agents can read it.

## The AI

Chat, change review, sketches and designs need an AI server with an OpenAI-compatible API, on your machine or online. By default Projectbook looks for it at `http://127.0.0.1:8080/v1`. Without it, the rest of the app works the same.

| Variable | What it is for | Default |
| --- | --- | --- |
| `PROJECTBOOK_ROOT` | Project folder that is opened on starting | The current folder |
| `PROJECTBOOK_LLM_URL` | Address of the AI server | `http://127.0.0.1:8080/v1` |
| `PROJECTBOOK_LLM_MODEL` | Model to use. Required with a key | The first one the server offers |
| `PROJECTBOOK_LLM_KEY` | Key, for services that ask for one | None |

The address, the model and the key can also be chosen in **Settings**, without touching any file. What is chosen there goes before these variables, and the key is saved in `_projectbook/.cache`, outside Git.

For a service with a key, such as OpenRouter, from `.env`:

```sh
PROJECTBOOK_LLM_URL=https://openrouter.ai/api/v1
PROJECTBOOK_LLM_MODEL=the-model-you-choose
PROJECTBOOK_LLM_KEY=your-key
```

The AI reviews your changes on its own a few seconds after you make them, so a paid service may charge you for each review. The AI only reads `_projectbook` unless you let it read your code in Settings; with an online service, that code is sent to it.

The app is in English, but the AI answers in the language you write in. In **Settings** you can choose another one. The documents it writes are always in English.

## Finding your way around

- **Create the project:** pick game, web or tool and start with its folders. You can change them whenever you want.
- **Map:** drag it to move around and use the wheel to zoom. Click a card to read and edit everything in it. `Ctrl+F` searches the whole project.
- **Read everything and Variables:** the full text of the project, and the data that repeats, written only once.
- **Questions:** the doubts the AI has, each with answers to choose from.
- **Chat:** each subject has its own thread. If the AI fails, retry without writing the message again.
- **Panes:** the two buttons at the top right of each section split it in two. Links open beside, at the exact spot.

## Frequently asked questions

**Do I have to install Node?** Not to open it with `Projectbook.bat`. If your computer has no Node, or one that is too old, Projectbook downloads its own copy, about 30 MB, into its folder. It does not install anything on the computer.

**Do I need a terminal or to know how to program?** No. The window that opens with `Projectbook.bat` only has to stay open while you use Projectbook. Closing it stops it.

**Why does it take so long the first time?** It downloads its parts and prepares the app. It happens again only after an update.

**It says another program is using the port. What do I do?** Nothing: Projectbook uses the next free one and opens the browser there.

**Does it work without an AI?** Yes. The map, the documents, the variables and the search work the same. Chat, reviews and drawing designs need [one](#the-ai).

**Where is what I write?** In the `_projectbook` folder of your project, as plain files. To make a copy, copy that folder.

**How do I remove it?** Delete the folder of Projectbook. Your projects stay in theirs.

## Privacy

- The app only listens on your machine. It has no password, so do not expose it to a network.
- The text of your documents is sent only to the AI server you configure. The key stays in `.env`, which Git ignores.
- Conversations, the AI log, designs you have not accepted, unanswered questions and what you remove are kept in `_projectbook/.cache`, which Git ignores. What you remove goes to `_projectbook/.cache/trash`.
- The list of recent projects is kept in your user folder, outside any project.

## Contributing

Issues, forks and pull requests are welcome. [_projectbook](_projectbook/project.md) describes how Projectbook works and [AGENTS.md](AGENTS.md) sums it up for coding agents. If your change takes a decision, write it in its document as part of the same change.

Before opening a pull request, check that these pass:

```sh
npm run check
npm test
npm run build
```

`AGENTS.md` is generated: change `_projectbook` and use **Hand off to the AI** instead of editing it.

## License

Copyright (C) 2026 [DiceNook](https://dicenook.com/)

[GPL-3.0-or-later](LICENSE). You can use, change and share Projectbook. If you distribute a modified version, it must be under the same license and include its source code.

### Forks

Forks are welcome under the license. Please give yours its own name, say that it is unofficial and based on Projectbook, and keep the DiceNook copyright notice.
