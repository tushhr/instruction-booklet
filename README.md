# Instruction Booklet

Make puzzle and sudoku contest instruction booklets (IBs) in the browser and share them as a link.

**Open the editor:** <https://tushhr.github.io/instruction-booklet/edit.html>

The whole booklet lives in the link. Nothing is uploaded or stored anywhere: anyone with the link sees the booklet.

## How to use

1. Open the editor. Continue your last booklet, or pick your series (or **Blank**) to start a new one.
2. Fill in the sections: **Contest**, **Puzzle types** (from the library or a Penpa link), **Puzzles**, **Rules**
   and **More** (credits, extra pages, version). Jump between them in any order. The preview on the right updates
   as you type, and the checks under the form point out anything missing. On a phone, tap **Preview** to see it.
3. **Copy link** and share it, or put it on your contest page.

**New** in the top bar starts another booklet or opens a booklet link. Your booklet is kept in this browser, so
opening the editor again lets you continue it.

## Modes

| Link | What it shows |
| --- | --- |
| `index.html#d=…` | **View:** the booklet as pages, for reading online. |
| `…&mode=print` | **Download:** print layout with solutions at the end, and a **Print / Save as PDF** button. |
| `…&embed=1` | **Embed:** no top bar, for putting the booklet inside another page (e.g. a contest page). |

**Download → PDF** is the one to use. **Download → Word** gives an editable `.docx`; use it only if you want to
add something of your own (an extra front page, logos), since the layout can shift in Word.

## Templates

- **Blank:** for any contest, anywhere. No series logo and no Logic Masters India lines.
- **Series:** Sudoku Mahabharat, Puzzle Ramayan, Indian Puzzle Championship, Indian Sudoku Championship and
  Monthly contest. These show the series' logo and name — see [Logos and trademarks](#logos-and-trademarks).

## Run locally

```bash
python3 -m http.server 8768
```

Then open <http://localhost:8768/edit.html>.

## License

The code is under the [MIT License](LICENSE): use, copy, change and share it however you want, as long as you keep
the copyright notice that credits the author ([tushhr](https://github.com/tushhr)).

### Logos and trademarks

The logos in `assets/logos/` and the names Logic Masters India, Sudoku Mahabharat, Puzzle Ramayan, Indian Puzzle
Championship and Indian Sudoku Championship are trademarks of their owners. They are **not** covered by the MIT
License. The author is authorised to use them; nobody else gets any right to them from this repository.

If you copy, modify, host or reuse this tool, or use it to make a booklet that shows any of these logos or names,
you need permission from their owners first. A fork should remove these logos or replace them with its own.

### Your responsibility

Booklets are made entirely by the people who use the tool. The author does not check or endorse any booklet, and is
not liable for how the tool or its booklets are used. Whoever makes, publishes or shares a booklet is solely
responsible for it, including any use of the tool to imitate or forge another contest's instruction booklet.
