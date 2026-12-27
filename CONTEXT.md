# Markdown Cleaner (omf)

A line-based Markdown cleaner/reformatter. It rewrites only the constructs it
recognises (lists, pipe tables, escaped-underscore identifiers) and passes
every other line through byte-for-byte.

## Language

**Cleaner**:
The tool that rewrites a Markdown file into its canonical form.
_Avoid_: formatter, linter, pretty-printer

**Canonical form**:
The single output shape the cleaner always emits for a recognised construct,
regardless of how the input was written.
_Avoid_: normalised form, standard form

**Permissive input**:
Any recognised spelling of a construct is accepted (`-`, `+`, `*` bullets;
`1.` or `1)` numbered items; any existing numbering), and the cleaner always
emits the canonical form.
_Avoid_: lenient mode, auto-detect

**Line-based passthrough**:
A line the cleaner does not recognise as part of a list, table or identifier
is copied unchanged, including its line ending and trailing whitespace. The
cleaner never adds, removes or reflows lines.
_Avoid_: source-preserving, round-trip mode

**Fenced code block**:
Text between a matching pair of ``` or ~~~ fences. It is never rewritten. An
unclosed fence runs to end of file.

**Code span**:
Inline `text` delimited by backticks inside a line. Pipes and underscores
inside it are content, not syntax.

**Bullet**:
A list item whose canonical marker is `  * ` (two leading spaces, asterisk,
space).
_Avoid_: dash item, unordered list item

**Numbered item**:
A list item whose canonical marker is ` 1. ` (one leading space, number,
period, space). The number is `1` at every position in `one` numbering mode,
and increments per level in `increment` numbering mode (the default).

**Content column**:
The character index where a list item's text begins, i.e. immediately after
its marker and its space. Continuation lines of that item are indented to its
content column.

**Nesting step**:
Four columns. Each nesting level moves a child item's marker 4 columns right
of its parent's marker (bullets at 2, 6, 10...; numbered at 1, 5, 9...).
_Avoid_: 2-space indent, content-column nesting

**Continuation line**:
A non-marker line indented to or past the previous item's content column. It
belongs to that item and is re-indented to that item's content column.

**Table**:
A run of two or more consecutive lines that each begin and end with `|`
(trailing spaces after the final `|` are allowed), where the second line is a
separator row. Anything else is prose and passes through.
_Avoid_: grid, pipe block

**Separator row**:
The second line of a table: cells of dashes with optional `:` alignment
markers. Alignment markers are kept and count toward the column width.

**Ragged row**:
A table row whose cell count differs from the header's. It is copied
verbatim; the rest of the table is still re-padded.
_Avoid_: malformed row, broken row

**Column width**:
The length of the longest cell text in the column, plus one space of padding
on each side. Every cell, including the last, is padded to it so all `|`
align vertically.

**Rule 4 token**:
A maximal run of letters, digits and underscores that contains at least one
backslash-escaped underscore. It is unescaped and wrapped in backticks
(`II\_API\_LOG` -> `II_API_LOG`). Tokens with only bare underscores are left
alone.
_Avoid_: identifier rule, underscore escaping

**Numbering mode**:
`increment` (default; `1.`, `2.`, `3.`...) or `one` (`1.` everywhere). Set
with `--numbering`. The counter resets on a new non-list block, not on a
blank line.

**Check mode**:
`--check`: print the names of files that would change, change nothing, exit 1
if any would change.

**Browser version**:
The same cleaner running in a web browser (`index.html` + `mdclean.js`),
emitting the same canonical form as the Python cleaner for the same input.
_Avoid_: web app, online tool

**Differential check**:
A test that feeds the same input to the Python cleaner and the browser
version and asserts identical output.
_Avoid_: parity test, cross-check
