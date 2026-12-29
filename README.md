# NorthVow

[![CI](https://github.com/amezqueta/NorthVow/actions/workflows/ci.yml/badge.svg)](https://github.com/amezqueta/NorthVow/actions/workflows/ci.yml)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSE)

Local web app where everything about a game, a website or a tool lives in a single place before you build it. You see it on a map, a critical AI helps you define it, and the AI that builds it reads it from a short `AGENTS.md`.

![The whole project on a map, with the state of each folder](.northvow/screens/map/map.png)

It is all plain files inside a `.northvow` folder in your project, so it travels with Git and you can edit it by hand.

## Getting started

Requires [Node](https://nodejs.org) 22.17 or later and Git.

```sh
git clone https://github.com/amezqueta/NorthVow.git
cd NorthVow
npm install
npm run dev
```

Open http://localhost:5273. You will see NorthVow's own project, which is a good example to look around in.

To open your project instead, copy [.env.example](.env.example) as `.env` and set `NORTHVOW_ROOT` to its folder. It does not need a `.northvow` folder yet: NorthVow helps you create it.

For the compiled version: `npm run build` and then `npm start`.

## The AI

Chat, change review and sketches need an AI server with an OpenAI-compatible API, on your machine or online. By default NorthVow looks for it at `http://127.0.0.1:8080/v1`. Without it, the rest of the app works the same.

| Variable | What it is for | Default |
| --- | --- | --- |
| `NORTHVOW_ROOT` | Project folder that is opened | The current folder |
| `NORTHVOW_LLM_URL` | Address of the AI server | `http://127.0.0.1:8080/v1` |
| `NORTHVOW_LLM_MODEL` | Model to use. Required with a key | The first one the server offers |
| `NORTHVOW_LLM_KEY` | Key, for services that ask for one | None |

For a service with a key, such as OpenRouter, put this in `.env`:

```sh
NORTHVOW_LLM_URL=https://openrouter.ai/api/v1
NORTHVOW_LLM_MODEL=the-model-you-choose
NORTHVOW_LLM_KEY=your-key
```

The AI reviews your changes on its own a few seconds after you make them, so a paid service may charge you for each review.

The app is in English, but the AI answers in the language you write in.

## Usage

1. **Create the project:** pick game, web or tool and start with its folders. You can change them whenever you want.
2. **Map:** drag it to move around and use the wheel to zoom. Click a card to read and edit everything in it. `Ctrl+F` searches the whole project.
3. **Read everything, Variables and Questions:** the full text of the project, the data that repeats, and what is not clear yet.
4. **Panes:** the two buttons at the top right of each section split it in two. Links open beside, at the exact spot.
5. **Review:** the AI looks at each change and proposes what else would have to change, or warns about what clashes. You can ask it before deciding. Nothing changes until you accept it.
6. **Hand off to the AI:** generates `AGENTS.md` at the root of your project.

![A conflict found by the AI, a question about it and another solution](.northvow/functions/review/review.png)

## Privacy

- The app only listens on your machine. It has no password, so do not expose it to a network.
- The text of your documents is sent only to the AI server you configure. The key stays in `.env`, which Git ignores.
- Conversations, the AI log, unanswered questions and what you remove are kept in `.northvow/.cache`, which Git ignores. What you remove goes to `.northvow/.cache/trash`.

## Contributing

Issues, forks and pull requests are welcome. [.northvow](.northvow/project.md) describes how NorthVow works and [AGENTS.md](AGENTS.md) sums it up for coding agents. If you change how something behaves, update its document too.

Before opening a pull request, check that these pass:

```sh
npm run check
npm test
npm run build
```

`AGENTS.md` is generated: change `.northvow` and use **Hand off to the AI** instead of editing it.

## License

Copyright (C) 2026 [DiceNook](https://dicenook.com/)

[GPL-3.0-or-later](LICENSE). You can use, change and share NorthVow. If you distribute a modified version, it must be under the same license and include its source code.

### Forks

Forks are welcome under the license. Please give yours its own name, say that it is unofficial and based on NorthVow, and keep the DiceNook copyright notice.
