---
description: Draw a screen with the AI and arrange it by hand
---

# Design

Each folder can have several designs, each a screen in HTML and CSS, seen as it will look and changed by hand on the canvas. The canvas is the source; the AI proposes changes, and nothing is saved until the person accepts. They open beside the map from the [folder card](../folder-card/folder-card.md) and from the [Style](../style/style.md).

One design can hold several sections, the views or states of that screen, and the canvas shows them side by side to compare them at a glance. A different screen goes in its own file.

The person says what they want to see. The AI reads the project, the folders above and the folder of the design, and draws it. What the AI draws is a proposal. It is compared with what there was, and nothing is saved until it is accepted. The proposal opens in the editor; if the editor is already open on the same design, the proposal comes into view without opening another one. When accepted, the editor stays with the proposal applied, ready to polish by hand.

Changes are asked for in the [chat](../../functions/chat/chat.md), the only place to write to the AI. A button below the proposals, or in the middle of a design not drawn yet, opens the thread about this design, or a new one, ready to write. The result waits here to be compared and accepted. What is asked for is made from the design as it is seen, with what is not saved yet. With something chosen, it changes only that; with nothing chosen, the whole design or, if it has sections, the one the request is about; with a proposal in view, that proposal.

"Discuss in chat" opens the thread about a proposal, where the AI explains it and can change it. It opens only when pressed, and the conversation that was open stays in its tab.

Accepting a proposal keeps the changes made by hand and not saved yet on top of it, and none of them is lost.

## Proposals

A design can have several proposals waiting, the newest first. Choosing one shows it in place of the design; back in the design, it can be changed by hand while they wait. Accepting or discarding one leaves the others. Every proposal shows Retry, and pressing it generates a new one in place of it, losing the old one. It answers the same request with the design as it is now; if it fails, the old one stays. A proposal for one element changes only that element, so what was accepted or done by hand since then stays. If the element has changed meanwhile, the proposal is redone from the design as it is now and changes only that element.

The panel on the right holds the proposals. In a narrow pane it goes below the design. Each proposal says whether it comes from the editor, the chat or Review, what it changes, with the name of its section if it stays inside one, and what was asked when there was one, with a miniature that marks what changes and what is removed, the texts it adds and removes and whether the look changes. While the AI prepares one, the design is not changed by hand and its block at the top of the panel gets the flowing gradient, and the finished proposal replaces that block. A proposal being redone gets it too.

With a proposal, the AI can ask one single question: only when the documents leave open something that would change the design. The question goes in the proposal, with {{question.answers}} answers to press; another one is written in the chat. If it is about one element, that element is highlighted in the design. Answering redoes the proposal, and the new one waits with the others. The question does not stop anything: the proposal can be accepted without answering, and the question goes to [Questions](../../functions/questions/questions.md).

## Changing it by hand

Dragging moves an element to another place among the others, and a line shows where it will land. With "Free" it stays exactly where it is dropped. What is chosen has its tools above the design: align it, bold, italic, smaller or larger text, bullet list, choose the box around it, duplicate it, remove it and "Free". The ones for text change every text it holds, each from its own size. The size is changed from the edges and corners, and the text in its place, with a double click. The arrows move what is chosen and `Del` removes it.

Colors and type are shared by all the designs. They are changed in [Style](../style/style.md), or in the CSS of the code bar. A block that repeats in several designs carries a `shared-block` name written in its HTML; each design keeps its own copy, and [Review](../../functions/review/review.md) warns when blocks with the same name differ. In the code, the lines a shared block holds are shown in a distinct color; in the preview, hovering a shared block outlines it and shows its name. A button in the top bar lists every named block with the designs that use it, and a name can be added there to the chosen element, or taken off it; a name no design uses leaves the list.

What is changed by hand can be undone and is saved with a button. If the file changes on disk meanwhile, a notice says so, compares both and lets the person keep theirs. Without that, it asks before saving. A design is a still picture: it does not run scripts or load anything from outside. If a file brings them, it says so before removing them.

## Sections

A section is a `<section data-section="Name">` around what changes from one view or state to another, be it the whole screen or a part of it. Each one is seen as a whole screen under its name, all at the same width and height, and responds to that width on its own. What is outside every section, such as a shared header, is written once and seen in all of them. With a single section, or none, the canvas shows one screen.

Everything is changed by hand as in any design, inside each section: an element is not dragged from one to another. Duplicating a whole section adds another beside it, with its name and a number. Pressing the name above a section shows it as wide as it fits, and the control that fits the canvas brings all of them back. Each one scrolls on its own.

A miniature shows the first section; the one of a proposal, the first that changes.

## Canvas and code

The design is responsive and seen at any width: a control shows the width in pixels and opens a dropdown with standard sizes (Phone 375, Tablet 768, Desktop 1280 and Wide 1920); dragging horizontally anywhere in it resizes the canvas and a single click on the number lets the person type a width. This stays active with a proposal in view, which is shown at the chosen width. It goes from 320 to 2560 pixels, also with the arrow keys, and it does not change the design. Every design opens at the width and height last used in any design, remembered on this machine so it is not shared through Git, and the very first opens at the width it was made for and 900 in height. The canvas pans and zooms like a map: empty space is dragged, the wheel zooms where the design is not longer, and a control at the bottom right steps the zoom and fits the canvas to the view.

The canvas also has a fixed height, set next to the width in the same way: Short 640, Medium 800, Standard 900, any number from 240 to 5000, or Full, which shows the whole design. A design with no remembered height is 900. A design that is longer has its own scroll: over it the wheel scrolls it, and with `Ctrl` it zooms. `Shift` with the wheel scrolls a list inside it.

Under the design, a code bar like developer tools shows the file in two columns, HTML on the left and CSS on the right, and both are edited there. The CSS column holds the styles of this design and, under them, the ones shared by all the designs. A button opens and folds the bar. Its upper edge is dragged to change its height, remembered per project. With a proposal in view, it shows the code of the proposal, only to read. What is chosen in the preview is highlighted in the code, and the CSS column highlights the rules that style it, marked with the chosen element's name; choosing a line chooses the element it holds in the preview, also one nested inside others.

## Acceptance criteria

- A proposal not decided yet is still there after closing the pane.
- Opening a design and saving it without changes leaves it the same.
- With the AI server off, designs open and are changed by hand.

## How it will look

[Design of Design](design.html)
