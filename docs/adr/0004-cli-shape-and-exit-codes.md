# CLI shape and exit codes

`mdclean [--check] [-i] [--numbering increment|one] [FILE ...]`, `-` means
stdin, stdout by default. Multiple files require `-i` or `--check`; a directory
argument is an error (no recursive walk in v1). Exit codes: 0 ok, 1 `--check`
found files that would change (the names are printed, one per line), 2 usage
error / missing file / `-i` combined with `--check`.

## Considered options

- In-place by default: fewer keystrokes, but a wrong path silently rewrites
  files with no dry run.
- `==> name <==` headers for multiple files on stdout: not Markdown content,
  breaks piping into a single-file consumer.

## Consequences

- `--check` is a CI gate; scripts must treat exit 2, not 1, as the real
  failure.
- No directory walk until the formatting rules are proven.
