---
description: Start it with a double click, without a terminal
---

# Open Projectbook

On Windows, double-clicking `Projectbook.bat`, in the folder of Projectbook, starts it and opens the browser. Nothing has to be typed.

- Node has to be installed. If it is missing or too old, the window says so in plain words and where to get it.
- The first time, and after an update, it downloads what is missing and builds the app on its own. That takes a few minutes and needs internet; the rest of the times it opens in a moment.
- It uses the compiled version, which starts sooner than the one for developing.
- A window stays open while Projectbook is in use. Closing it stops Projectbook and the [projects opened from it](../../screens/projects/projects.md).
- If Projectbook is already open, only the browser tab opens. Opening it again while it is getting ready does not start it twice.
- If another program has port 5273, it takes the first free one below, down to 5264. The ones above are for the projects opened from the header.
- If something fails, the window stays open and says what to do. The technical detail is only shown then.
