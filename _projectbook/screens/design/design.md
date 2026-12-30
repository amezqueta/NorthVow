---
description: Draw a screen with the AI and arrange it by hand
---

# Design

Each folder can have several designs, one per view or state: a screen in HTML and CSS, seen as it will look and changed without writing code. They open beside the map from the folder card and from the [gallery](../gallery/gallery.md).

- The person says what they want to see. The AI reads the project, the folders above and the folder of the design, and draws it.
- What the AI draws is a proposal. It is compared with what there was, and nothing is saved until it is accepted. The proposal opens in the editor; if the editor is already open on the same design, the proposal replaces what it shows without opening another one. When accepted, the editor stays with the proposal applied, ready to polish by hand. Asking for something else continues from the proposal.
- The panel on the right holds the proposal, with the texts it adds and removes and whether the look changes, and the place to ask. In a narrow pane it goes below the design.
- The [chat](../../functions/chat/chat.md) can also propose a design. It waits here to be compared and accepted, like the ones asked for in the editor.
- With something chosen, the request changes only that. With nothing chosen, it changes the whole design.
- A hierarchy panel lists the sections and blocks of the design; choosing one highlights it in the preview. Boxes that only wrap another one are left out. Each one can be folded, and so can the panel. In a narrow pane it starts closed, and a button opens it.
- Dragging moves an element to another place among the others, and a line shows where it will land. With "Free" it stays exactly where it is dropped.
- What is chosen has its tools above the design: move it, duplicate it, remove it, choose the box around it and "Free".
- The size is changed from the edges and corners, and the text in its place, with a double click. The arrows move what is chosen and `Del` removes it.
- It is seen on a computer, a tablet or a phone.
- Colors and type are shared by all the designs. Changing one there changes it in all of them.
- What is changed by hand can be undone and is saved with a button. If the file changes on disk meanwhile, a notice says so, compares both and lets the person keep theirs. Without that, it asks before saving.
- A design is a still picture: it does not run scripts or load anything from outside. If a file brings them, it says so before removing them.

## Acceptance criteria

- A proposal not decided yet is still there after closing the pane.
- Opening a design and saving it without changes leaves it the same.
- With the AI server off, designs open and are changed by hand.

## How it will look

[Design of Design](design.html)
