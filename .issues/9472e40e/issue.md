Implement the Markdown cleaner as a single stdlib-only Python file `mdclean.py` (Python 3, no deps). Design settled in a grill-ask session; docs are in CONTEXT.md and docs/adr/0001..0005.

Rules:
1. Bullets canonical `  * ` (2 spaces, asterisk, space); continuation lines indent to the item's content column (4 for depth 0).
2. Numbered items canonical ` 1. ` (1 leading space); continuation lines indent to content column 4.
3. Tables: pipe blocks of >=2 consecutive lines starting and ending with `|` (trailing spaces after final `|` allowed), line 2 must be a separator row. Column width = longest cell text + 2 (1 space each side), including the last column, so all `|` align. `\|` and pipes inside backtick code spans are content. `:---:` alignment markers kept and counted in width. Ragged rows copied verbatim; rest of table still re-padded.
4. Underscores: maximal token ([A-Za-z0-9_]+) containing at least one `\_` -> unescape and wrap in backticks. Every non-fenced line, skipping code spans. Bare-underscore tokens untouched.

Structure:
- Line-based passthrough; never add/remove/reflow lines; unrecognised lines byte-for-byte.
- Fenced code blocks (``` and ~~~, 3+, unclosed runs to EOF) untouched.
- Nesting: fixed 4-column step per level (bullets 2,6,10; numbered 1,5,9). Depth inferred relative to previous item's content column (marker at/past it = child; non-marker at/past it = continuation).
- Permissive input (`-`,`+`,`*`; `1.`,`1)`), canonical output.
- Numbering: `--numbering increment|one`, default increment; per-level counters; counter resets on a new non-list block, not on a blank line.
- Nested lists handled; blockquotes and indented tables pass through untouched.
- Preserve dominant line ending (LF/CRLF) and final-newline presence.
- Rewritten lines carry no trailing whitespace; untouched lines keep theirs.
- UTF-8 with surrogateescape.

CLI: `mdclean [--check] [-i] [--numbering increment|one] [FILE ...]`; `-` = stdin; stdout default; multiple files require -i or --check; directory argument = error. Exit 0 ok / 1 --check would-change (prints names) / 2 error. Idempotent.

Tests deferred to a later session (user: "lets tackle tests later").

Open/review items: hash:33512606 (review rule 4 underscore backticking scope), hash:9d06a3ca (pad ragged table rows with empty cells - idea).