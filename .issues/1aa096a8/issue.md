User request: "I want a html/js version where I can copy/paste into a web browser."

Goal: a browser-usable version of mdclean (the Python cleaner: lists, pipe tables, rule 4 escaped-underscore identifiers, line-based passthrough) that needs no Python install.

Design grilling (grill-ask) in progress. Open design questions:
- Delivery form: single self-contained mdclean.html vs devtools console snippet vs split html+js vs hosted page.
- Parity: full parity with mdclean.py as it is now, vs also including open ideas hash:33512606 (rule 4 scope) / hash:9d06a3ca (ragged-row padding), vs subset.
- UI (waits on delivery form): paste-only vs file open/save, live re-clean vs Clean button, copy-output, numbering toggle (increment/one).
- Testing/parity harness in JS (Node is available: v24.16.0).
- Byte handling: browser text is UTF-16, no Python surrogateescape; textarea paste normalises CRLF to LF.

No implementation yet.