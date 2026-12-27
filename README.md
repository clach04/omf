# mdclean

https://github.com/clach04/omf - Opinionated Markdown Formatter - python gfm reformatter/cleaner (zero config)

A line-based Markdown cleaner. It rewrites three constructs:

 1. lists
 2. pipe tables
 3. escaped-underscore identifiers - into one canonical shape

Copies every other line byte-for-byte.

It never adds, removes or reflows lines. Fenced code blocks are never touched.
Running it twice gives the same result as running it once.

Single file, Python 3, standard library only, no dependencies.

## Usage

```
mdclean [--check] [-i] [--numbering increment|one] [FILE ...]
```

With no `FILE`, or with `-`, it reads stdin and writes stdout.

| Option                       | Effect                                                                                  |
| ---------------------------- | --------------------------------------------------------------------------------------- |
| `--check`                    | Print the names of files that would change, change nothing. Exit 1 if any would change. |
| `-i`, `--in-place`           | Rewrite files in place.                                                                 |
| `--numbering increment\|one` | Numbered list mode: `1.`, `2.`, `3.`... (default) or `1.` everywhere.                   |

Examples:

```sh
# preview to stdout
mdclean notes.md

# pipe through it
cat notes.md | mdclean - > notes.clean.md

# rewrite in place
mdclean -i notes.md

# CI gate: exit 1 if anything would change
mdclean --check notes.md
```

Exit codes: `0` ok, `1` `--check` found files that would change, `2` error
(usage error, missing file, directory argument, `-i` combined with `--check`,
or several files without `-i`/`--check`).

## What it rewrites

### Lists

Input markers are permissive: `-`, `+` or `*` for bullets, `1.` or `1)` for
numbered items, in any indentation. Output is canonical: bullets are
`  * ` (two spaces, asterisk, space), numbered items are ` 1. `. Numbers are
renumbered per level and reset on a new non-list block - but not on a blank
line.

Nesting moves four columns per level (bullets at 2, 6, 10; numbered at 1, 5, 9).
Depth is inferred from the previous item's content column, so
hand-written two-space nesting is re-indented to the four-column step.
Continuation lines are re-indented to their item's content column (4 at depth 0).

```markdown
before
- one
  - nested
1) first
1) second

after
  * one
      * nested
 1. first
 2. second
```

Blockquotes (`> - item`) and indented tables pass through untouched: only
list children are recognised inside an open item.

### Pipe tables

A table is two or more consecutive lines that each start and end with `|`
(trailing spaces after the final `|` are allowed), where the second line is a
separator row of dashes with optional `:` alignment markers.

Column width is the longest cell text in the column plus two - one space of
padding on each side - and every cell, including the last, is padded so all
`|` line up. The separator row is not cell text: it is regenerated as dashes
filling the column width, keeping its `:` markers, which raise the column's
minimum width by one character (`:---`, `---:`) or two (`:---:`).

A `\|` and a pipe inside a backtick code span are content, not separators.
A ragged row (cell count differing from the header's) is copied verbatim; the
rest of the table is still re-padded.

```markdown
before
| Name | Value |
|---|---|
| a | bbbb |

after
| Name | Value |
| ---- | ----- |
| a    | bbbb  |
```

### Escaped-underscore identifiers

A maximal run of letters, digits and underscores that contains at least one
backslash-escaped underscore has its escapes removed and is wrapped in
backticks. This applies on every non-fenced line, skipping code spans. Tokens
whose underscores are already bare are left alone, so the escape is the signal
that the author meant an identifier.

```markdown
before
see OPENROUTER\_API\_KEY and bare OPENROUTER_API_KEY

after
see `OPENROUTER_API_KEY` and bare OPENROUTER_API_KEY
```

## What it leaves alone

Everything else is copied byte-for-byte, including trailing whitespace:

  * fenced code blocks (```` ``` ```` or `~~~`, three or more, unclosed to EOF);
  * inline code spans;
  * blockquotes and indented tables;
  * prose, headings, links, emphasis, HTML - anything not listed above;
  * the thematic breaks `---`, `* * *`, `___`.

Rewritten lines carry no trailing whitespace. The dominant line ending (LF or
CRLF) and the presence or absence of a final newline are preserved, and files
are read and written as UTF-8 with `surrogateescape`, so bytes that are not
valid UTF-8 survive unchanged.

## Design

The design is settled in `CONTEXT.md` (glossary) and `docs/adr/0001..0005`:

  * `0001-line-based-passthrough.md` - why it rewrites lines instead of parsing
    and re-rendering Markdown.
  * `0002-table-width-formula-over-example.md` - the width formula, and why the
    worked example was re-padded.
  * `0003-fixed-4-space-nesting-step.md` - the four-column nesting step.
  * `0004-cli-shape-and-exit-codes.md` - the CLI shape and exit codes.
  * `0005-rule4-escaped-underscores-only.md` - the escaped-underscore rule.

## Browser version

`index.html` + `mdclean.js` are a browser port of the same rules (a hand port,
kept in step with `mdclean.py` by the tests; see
`docs/adr/0006-browser-version-hand-port.md`).

Open `index.html` in a browser, or serve the repo with GitHub Pages and use
the site root URL. Paste Markdown into the input box (or use **Open .md
file**), the output updates as you type, then **Copy output** or **Download
cleaned**. The numbering select mirrors `--numbering increment|one`.

Notes:

  * Pasted text arrives LF-only (browsers normalise textarea line endings);
    files opened with the file picker keep their CRLF endings.
  * A file that is not valid UTF-8 is rejected with an error, because the
    browser port does not yet replicate Python's byte round-trip.
  * Output is the same as `mdclean.py` on the same input.

## Tests

```
py tests/test_mdclean.py
node tests/test_mdclean.js
```

`py tests/test_mdclean.py`: 100 stdlib `unittest` cases (also runnable under
`pytest`) covering the rule matrix, nesting, ragged rows, CRLF, fences,
idempotency and the CLI.

`node tests/test_mdclean.js`: the JS suite (plain Node script, no
dependencies) ports those cases and adds a differential check that runs the
same inputs - ported cases plus a seeded fuzz batch - through `mdclean.py`
and `mdclean.js` and asserts identical output. The differential check is
skipped when Python is not found.
