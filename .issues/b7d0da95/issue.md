Idea raised during the browser-version design grilling (parent: hash:1aa096a8 "Markdown cleaner: HTML/JS browser version").

Python mdclean.py reads/writes UTF-8 with surrogateescape, so bytes that are not valid UTF-8 round-trip unchanged. The browser port (index.html + mdclean.js) currently REJECTS invalid UTF-8 files with an error instead (TextDecoder fatal mode) - chosen to get a POC fast.

Future idea: replicate the round-trip in JS (~30 lines): decode bytes with TextDecoder and map invalid bytes to lone surrogates / a private sentinel, then re-encode them to the same bytes on download. Then the browser tool matches mdclean.py on Latin-1 / binary-ish files too.

Note: textarea pastes are always normal strings and cannot carry invalid bytes, so this only affects opened files.