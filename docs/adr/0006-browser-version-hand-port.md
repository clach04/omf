# Browser version: a hand port in mdclean.js, not Pyodide

A browser version ships as `mdclean.js` (a hand port of the rules in
`mdclean.py`) plus `index.html` at the repo root. Pyodide/WASM was rejected:
it drags in a multi-megabyte Python runtime and a network fetch, against the
"no dependencies" rule. The JS file is separate from the HTML (not inlined)
so the Node test suite can load it; `index.html` is the repo-root page so it
serves at the GitHub Pages site root as well as opening locally.

## Considered options

- Single self-contained HTML with the JS inline: one file to copy, but the
  test suite cannot `require()` it, so the rules would go untested.
- Devtools console snippet: no page UI, awkward multi-line input.
- Hosted-only page: needs a network connection and Pages setup to run.

## Consequences

- The rules exist twice (Python and JS) and are kept in step by
  `tests/test_mdclean.js`, which ports the Python cases and runs a
  differential check (ported inputs + seeded fuzz) against `mdclean.py`,
  skipped when Python is not found.
- The JS cleaner mirrors `mdclean.py` exactly, including its current limits:
  bare-underscore tokens are not touched (hash:33512606, review rule 4
  underscore backticking scope) and ragged table rows are copied verbatim
  (hash:9d06a3ca, pad ragged rows with empty cells).
- Browser text is UTF-16 strings, not bytes: opened files are decoded with a
  fatal `TextDecoder`, so a file that is not valid UTF-8 is rejected with an
  error instead of being silently corrupted. Python's surrogateescape
  byte round-trip is not ported yet (hash:b7d0da95, port surrogateescape byte
  round-trip to JS).
- A textarea always normalises CRLF to LF, so pasted input is cleaned with LF
  endings; files opened with the file picker keep their CRLF because the page
  keeps the decoded raw text alongside the textarea copy.
