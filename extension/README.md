# Meetlo Picasso

Draw highlights, pen strokes and fading ink on top of any web page. Built for presenting in Zoom/Meet/Teams when you share a single Chrome window: the drawing lives inside the page, so it is part of the window that gets shared.

## Install (Chrome / Edge / Brave)

1. Open `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked** and pick this `meetlo-picasso` folder
4. Pin the extension from the puzzle-piece menu so the icon is one click away

## Use

- Click the toolbar icon or press **Alt+Shift+D** (the default) to start drawing. Press it again, press **Esc**, or click the **✕** to close.
- **Closing erases everything you drew.** Nothing carries over to the next time you open it.
- **Disappearing ink (hourglass button).** Click it and everything you draw, whatever the tool, fades away on its own. Hover it to pick 1, 2, 5 or 10 seconds (5 by default). Click again to turn it off. Marks made while it is on are not part of undo.
- **The pointer shows what you are drawing.** The crosshair carries a small badge of the selected tool (pen, highlighter, fading ink, eraser, rectangle, circle, arrow or text).
- **The toolbar remembers if you hid it** (**H** or the hide button), also the next time you open drawing or load a page. While it is hidden, pressing the shortcut (or the extension icon) brings the toolbar back instead of closing; press again to close.

## Change the shortcut

Open the settings page (right-click the extension icon and choose **Options**, or click the sliders button in the drawing toolbar) and press **Change it in Chrome's shortcut page**, or go to `chrome://extensions/shortcuts`. Click the box next to **Toggle drawing mode** and press the keys you want. Set its scope to **Global** to use it while another app such as Zoom has focus.

- While drawing is open the shortcut closes drawing, or shows the toolbar first if you hid it.
- The extension asks for no access to websites. It only runs on a page when you click the icon or use the shortcut (Chrome's `activeTab` permission).

- Shapes are outlines. Drag from one corner to the opposite corner. The eraser removes a shape when you touch its outline.
- While drawing is open, **Clear** wipes the canvas and **Undo**/**Redo** step through your strokes.
- **Color and thickness** are two small buttons in the toolbar. Hover over one (or tap it) and a menu pops up with the palette or the six thickness dots, so they take no room in the toolbar. The color menu also holds the shuffle button.
- **Shuffle** (the crossed-arrows button in the color menu, or **S**): every new stroke, shape or text gets its own random gradient of 2 to 3 colors, like Presentify's random-gradient tool. Click any solid color to turn it off.

| Key | Action |
| --- | --- |
| 1 / 2 / 3 / 4 | Pen / Highlighter / Fading ink / Eraser |
| R / C / A | Rectangle / Circle (oval) / Arrow |
| S | Shuffle colors on / off |
| T | Text: click, type, then **Enter** or **Esc** to place it (**Shift+Enter** for a new line) |
| `[` and `]` | Thinner / thicker (six steps: 1.5, 3, 4, 5, 7 and 10 px for pen and shapes; the thickness menu in the toolbar does the same) |
| Hold **Shift** while drawing | Pen, highlighter: straight line. Rectangle, circle: square, perfect circle. Arrow: snap to 45 degrees |
| Hold **Space** | Temporarily click through to the page |
| **I** | Toggle "Interact" (page gets clicks and keys; draw again by pressing I) |
| **H** | Hide / show the toolbar (remembered between sessions; the shortcut also shows it again) |
| Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z | Undo / redo |
| **Esc** | Exit drawing mode |

The mouse wheel is switched off while drawing, so the page cannot move out from under your marks. Press **I** or hold **Space** to scroll.

## Good to know

- Drawings are attached to the screen, not the page, so scrolling is disabled while drawing. Use Interact (I) or hold Space to scroll, then draw again.
- Not available on `chrome://` pages, the Chrome Web Store or the built-in PDF viewer (the icon shows "N/A").
- The drawing layer covers the top page, not individual embedded iframes, though the shortcut itself works while focus is inside an iframe.
- It cannot draw over Chrome's own UI (tabs, address bar) or other apps.
- Browser fullscreen video can sit above the overlay.

## Continue developing with Claude Code

```sh
cd meetlo-picasso
claude
```

Files: `manifest.json` (Manifest V3), `background.js` (injects the drawing script on demand), `content.js` (canvas overlay, toolbar, tools), `options.html`/`options.css`/`options.js` (settings page; the shortcut itself is Chrome's own). After editing, press the reload icon on the extension card in `chrome://extensions` and refresh the tab.
