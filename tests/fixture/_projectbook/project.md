---
description: Local web app where everything about a game, a website or a tool lives in a single place before it is built
---

# Projectbook

## Type

Tool

## Goal

It is the bible of the project. The person takes it in at a glance on a map, a critical AI helps define it better, and the AI that builds it works from those premises as if they were a constitution.

## Out of scope

- Building the final product: another AI does that.
- Agents, experts or skills for that other AI.
- Real-time collaboration: Git is used for that.

## Technology

SvelteKit with Svelte 5 and TypeScript, on Node 22.17 or later.

## Commands

- Types: `npm run check`
- Tests: `npm test`
- Build: `npm run build`

## Done means

- The three commands above pass.
- If the behavior changes, so does the document of its folder in `_projectbook`.

## Index

- [Vision](vision/vision.md): What problem it solves and what sets it apart from a pile of notes
- [Personas](personas/personas.md): Who uses it and in what situation
- [Functions](functions/functions.md): What the tool does and how it behaves
- [Screens](screens/screens.md): What is seen and how it is operated
- [Data](data/data.md): What _projectbook stores and in what format
- [Rules](rules.md): What holds across the whole project
