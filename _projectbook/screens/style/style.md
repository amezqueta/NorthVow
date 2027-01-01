---
description: All the designs of the project, with the colors and type they share
---

# Style

A menu screen with a grid of every design file in the project, in one section per main folder. Each card shows a small preview and the folder it lives in.

Opening a design opens [Design](../design/design.md) on it, beside the map, the same way the [folder card](../folder-card/folder-card.md) does. The previews are drawn from the files, without running them, and share the colors and type of all designs.

A design with a proposal waiting is marked in its card. A design that does not take them from `design.css`, or brings its own type or more colors of its own than shared ones, is marked "Off-look" in its card, and the mark says why. Black, white, greys and see-through colors do not count. Clicking the mark opens a chat that asks the AI to bring the design to the shared look, and proposes the changes to accept.

A block at the top shows the main colors with their values. Its button changes the colors and type written in `:root` of `design.css`, and every preview redraws with them at once. Each change is saved and can be undone. Each section is folded and unfolded from its title, which says how many designs it has, and the browser remembers it. A line separates the sections, folded or not. A folder without designs, in it or below, does not appear.

## How it will look

[Design of Style](style.html)