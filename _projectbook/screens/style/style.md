---
description: All the designs of the project, with the colors and type they share
---

# Style

A menu screen with a grid of every design file in the project, in one section per main folder. Each card shows a small preview and the folder it lives in.

Opening a design opens [Design](../design/design.md) on it, beside the map, the same way the [folder card](../folder-card/folder-card.md) does. The previews are drawn from the files, without running them, and share the colors and type of all designs.

A design with a proposal waiting is marked in its card. A design that does not take them from `design.css`, or brings its own type or more colors of its own than shared ones, is marked "Off-look" in its card, and the mark says why. Black, white, greys and see-through colors do not count. Clicking the mark opens a chat that asks the AI to bring the design to the shared look, and proposes the changes to accept.

The header has a button that opens the [Designer](designer.html), a tool that changes the colors and type written in `:root` of `design.css`, and every preview redraws with them at once. The tool shows the accent with its value and the family derived from it: each derived tone is the accent mixed with a fixed role — hover with 12% black, strong with 30% black, soft with 75% of the background, accent-text with 35% white — so changing the accent re-derives the whole family at once. Surfaces, texts and semantic colors (ok, warn, danger) are fixed values that do not follow the accent. The accent is picked from a field and preset swatches, each derived tone can be copied, and a preview panel shows buttons, links and badges with the chosen colors before applying. The type is changed in the same tool, row by row. Each change is saved and can be undone. Each section is folded and unfolded from its title, which says how many designs it has, and the browser remembers it. A line separates the sections, folded or not. A folder without designs, in it or below, does not appear.

## How it will look

[Design of Style](style.html)

[Designer](designer.html)