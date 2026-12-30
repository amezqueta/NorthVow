---
description: Draw a screen with the AI and arrange it by hand
---

# Design

Each folder can have designs: a screen in HTML and CSS, seen as it will look and changed without writing code. They open beside the map from the folder card.

- The person says what they want to see. The AI reads the project, the folders above and the folder of the design, and draws it.
- What the AI draws is a proposal. It is compared with what there was, and nothing is saved until it is accepted. When accepted, the editor opens with the proposal applied, ready to polish by hand. Asking for something else continues from the proposal.
- With something chosen, the request changes only that. With nothing chosen, it changes the whole design.
- Dragging moves an element to another place among the others, and a line shows where it will land. With "Free" it stays exactly where it is dropped.
- The size is changed from the edges, and the text with a double click. The arrows move what is chosen and `Del` removes it.
- It is seen on a computer, a tablet or a phone.
- Colors and type are shared by all the designs. Changing one there changes it in all of them.
- What is changed by hand can be undone and is saved with a button. If the file changes on disk meanwhile, it asks before saving.
- A design is a still picture: it does not run scripts or load anything from outside. If a file brings them, it says so before removing them.

## Acceptance criteria

- A proposal not decided yet is still there after closing the pane.
- Opening a design and saving it without changes leaves it the same.
- With the AI server off, designs open and are changed by hand.
