# Design

Every design choice of Selfwind: the brand, the components and each screen. Read this file before you change how a screen looks; read an artboard only when you need that screen's details.

The canvas with every Selfwind screen and the brand guide: https://claude.ai/artifact/7Zwy9Mhr4AKaf7XPWexbrL

`design/project/` holds the canvas's source: the same files as the canvas, so the repo and the canvas show the same thing.

| File | What it is |
| --- | --- |
| `design/project/Main.dc.html` | Brand guide: mark, colors, type, shape, words |
| `design/project/Components.dc.html` | The parts screens are built from: buttons, tags, lane heads, cards, meters |
| `design/project/Board.dc.html` | The board screen, clickable, with example data |
| `design/project/canvas.json` | Where each artboard sits on the canvas, and its two pages: Brand and Screens |

## Tokens

Read these instead of the artboards when you only need a value.

| Token | Value | Use |
| --- | --- | --- |
| night | #1D1A3A | ground of every screen |
| card | #2C2856 | cards and panels |
| paper | #FFF8EE | text, borders, lines |
| dim | #CFC8E8 | second text, labels |
| coral | #FF8A65 | needs you, bugs |
| sky | #7FD8FF | building |
| yellow | #FFD166 | the one main action, selected |
| lilac | #B9A8FF | intake, features |
| mint | #7BE495 | healthy, found |
| shade | #0E0C24 | quiet shadow |

- Type: Rubik 800 for titles and heads (heads upper case, 15 px, 0.06em), Rubik 500 for text (14–15 px), IBM Plex Mono 600 for ids, numbers and commands (11–13 px).
- Shape: 3 px paper borders; corners 10 px (cards, buttons), 12 px (panels), round (pills, tabs); shadows 4–6 px, no blur, colored by state. Dashed means empty or not yet.
- Words: plain English, result first, a button says what happens, a question comes with advice, no emoji.

## Keeping it current

- A change to a screen in the code changes its artboard here, in the same change.
- A new screen gets a new artboard on the Screens page.
- A new color, font or part goes into the brand guide or Components first, then into a screen.
- After an edit here, publish the changed files to the canvas, so the two stay the same.
