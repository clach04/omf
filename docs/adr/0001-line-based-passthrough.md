# Line-based passthrough, not a full Markdown parse

The cleaner reads a Markdown file line by line and rewrites only the constructs
it recognises (lists, pipe tables, escaped-underscore identifiers); every other
line is copied byte-for-byte. A full parse-and-re-render (markdown-it, mistune)
was rejected: it adds a dependency, re-renders things nobody asked to change
(emphasis markers, link style, escaping), and fights the requirement to
preserve line lengths. The cost accepted: a table or list inside a blockquote
or an indented table is never reformatted, and nothing outside the four rules
gets fixed.

## Consequences

- Output is idempotent by construction (running twice equals running once).
- Fenced code blocks (``` and ~~~) pass through untouched.
- No Markdown library, no dependencies.
