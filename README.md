# Instructions Booklet

Make puzzle and sudoku contest instructions booklets (IBs) in the browser and share them as a link.

**Open the editor:** <https://tushhr.github.io/instruction-booklet/edit>

The whole booklet lives in the link. Nothing is uploaded or stored anywhere: anyone with the link sees the booklet.

## How to use

1. Open the editor. Continue your last booklet, or pick your series (or **Blank**) to start a new one.
2. Fill in the sections: **Contest**, **Puzzle types** (from the library or a Penpa link), **Puzzles**, **Rules**
   and **More** (credits, extra pages, version). Jump between them in any order. The preview on the right updates
   as you type, and the checks under the form point out anything missing. On a phone, tap **Preview** to see it.
3. **Share link** copies the booklet's link. Send it to people, or put it on your contest page.

Optional things are **+** buttons, such as **+ Description** or **+ Qualifier**. Press one to add it, and **×** to take it
off again. Whatever a booklet already uses is shown when you open it.

**New** in the top bar starts another booklet or opens a booklet link. Your booklet is kept in this browser, so
opening the editor again lets you continue it.

## Modes

| Link | What it shows |
| --- | --- |
| `…/instruction-booklet/#d=…` | **View:** the booklet as pages, for reading online. |
| `…&mode=print` | **Download:** print layout, and a **Print / Save as PDF** button. |
| `…&embed=1` | **Embed:** no top bar, for putting the booklet inside another page (e.g. a contest page). |

**Download → PDF** is the one to use. **Download → Word** gives an editable `.docx`; use it only if you want to
add something of your own (an extra front page, logos), since the layout can shift in Word.

**Example size:** one cell of every example grid is 8 mm. To change it, use **+ Cell size** on a puzzle type, or
**+ Example size** under **More** for all types (0 = all grids are drawn equally big). Example and solution stand side by side when both fit, else one below the other; the cell size stays the same. Only a grid wider than the whole page (or phone screen) is made smaller.

## Puzzle booklet

The start page makes two kinds of booklet. A **puzzle booklet** holds the contest puzzles themselves and is only ever
a PDF. It has no link: it stays in the browser it was made in, or in a file you save.

- **From an instructions booklet:** *Make the puzzle booklet* in the top bar (also under **New**) copies the
  contest, types, sizes and points, so only the puzzle links are left to add. The instructions booklet is not changed.
- **Keeping it in step:** the two share a key. After changing the instructions booklet, use **File → Update from the
  instructions booklet** in the puzzle booklet and paste the new Share link. It lists every change first, and asks which
  one to keep where both booklets changed. Penpa links and cell sizes stay. A link with another key is refused.
- **Next contest from an old booklet:** use **New → New contest from this one**, so it gets its own key.
- **File → Save file / Open file** keeps a backup or moves the booklet to another device. The file holds the contest
  puzzles, so share it only with people you trust.
- **Puzzle types** give the name, rule and answer key format, from the library or typed.
- **Puzzles:** every grid is drawn from the setter's own Penpa link. A link from any Penpa site works, as long as
  the puzzle after `&p=` is complete. Short links cannot be read.
- **Page:** A4, Letter, A3 or any size in mm; the cell size in mm, 8 by default (a puzzle can have its own); cover, rules and
  answer key format on or off.

**Download PDF** can lock the file with a password. It is encrypted with AES-256 in the browser, so neither the puzzles
nor the password are sent anywhere, and the password is not saved. The locked PDF holds pictures of the pages at print
resolution. Solutions are never printed.

## Templates

- **Blank:** for any contest, anywhere. No series logo and no Logic Masters India lines.
- **Series:** Sudoku Mahabharat, Puzzle Ramayan, Indian Puzzle Championship, Indian Sudoku Championship and
  Monthly contest. These show the series' logo and name — see [Logos and trademarks](#logos-and-trademarks).

## Run locally

```bash
python3 -m http.server 8768
```

Then open <http://localhost:8768/>.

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
responsible for it, including any use of the tool to imitate or forge another contest's instructions booklet.
