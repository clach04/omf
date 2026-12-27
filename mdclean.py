#!/usr/bin/env python3
"""mdclean - a line-based Markdown cleaner.

Only three constructs are rewritten:

* list items (bullets -> "  * ", numbered -> " 1. ") plus their continuation
  lines;
* pipe tables (re-padded so every "|" lines up);
* escaped-underscore identifiers (``II\\_API\\_LOG`` -> ```II_API_LOG```).

Every other line is copied byte-for-byte: nothing is added, removed or
reflowed.  Fenced code blocks are never touched.

See CONTEXT.md and docs/adr/0001..0005 for the settled design.
"""

from __future__ import annotations

import argparse
import os
import re
import string
import sys

__all__ = ["clean", "main"]

USAGE_ERROR = 2

# ---------------------------------------------------------------------------
# Line splitting / joining
# ---------------------------------------------------------------------------


def split_lines(text):
    """Split *text* into ``(content, ending)`` pairs, keeping line endings."""
    lines = []
    i = 0
    n = len(text)
    while i < n:
        j = text.find("\n", i)
        if j == -1:
            lines.append((text[i:], ""))
            break
        if j > i and text[j - 1] == "\r":
            lines.append((text[i:j - 1], "\r\n"))
        else:
            lines.append((text[i:j], "\n"))
        i = j + 1
    return lines


def dominant_eol(lines):
    """Return the dominant line ending of *lines* (CRLF or LF)."""
    crlf = sum(1 for _, ending in lines if ending == "\r\n")
    lf = sum(1 for _, ending in lines if ending == "\n")
    return "\r\n" if crlf > lf else "\n"


def _ending_for(ending, eol):
    """Ending used by a rewritten line: the dominant EOL, or nothing."""
    return eol if ending else ""


# ---------------------------------------------------------------------------
# Fenced code blocks
# ---------------------------------------------------------------------------

_FENCE_OPEN_RE = re.compile(r"^[ \t]*(`{3,}|~{3,})(.*)$")


def opening_fence(content):
    """Return ``(char, length)`` if *content* opens a fence, else None."""
    m = _FENCE_OPEN_RE.match(content)
    if not m:
        return None
    marker, info = m.group(1), m.group(2)
    # An info string for a backtick fence may not contain a backtick
    # (otherwise a line like ```code``` would look like a fence).
    if marker[0] == "`" and "`" in info:
        return None
    return marker[0], len(marker)


def closing_fence(content, char, length):
    """True if *content* closes a fence of *char* that is at least *length*."""
    s = content.strip()
    return len(s) >= length and set(s) == {char}


def fenced_flags(contents):
    """Return a list of booleans: True for every line inside a fence."""
    flags = []
    fence = None
    for content in contents:
        if fence is None:
            opened = opening_fence(content)
            if opened is not None:
                fence = opened
                flags.append(True)
            else:
                flags.append(False)
        else:
            flags.append(True)
            if closing_fence(content, fence[0], fence[1]):
                fence = None
    return flags


# ---------------------------------------------------------------------------
# Rule 4: escaped-underscore identifiers
# ---------------------------------------------------------------------------

_TOKEN_CHARS = frozenset(string.ascii_letters + string.digits + "_")


def code_spans(s):
    """Return ``[(start, end)]`` ranges of inline code spans (backticks incl.)."""
    spans = []
    i = 0
    n = len(s)
    while i < n:
        if s[i] != "`":
            i += 1
            continue
        j = i
        while j < n and s[j] == "`":
            j += 1
        run = j - i
        k = j
        close = -1
        while k < n:
            if s[k] == "`":
                m = k
                while m < n and s[m] == "`":
                    m += 1
                if m - k == run:
                    close = m
                    break
                k = m
            else:
                k += 1
        if close == -1:
            # Unclosed run: the backticks are literal text.
            i = j
        else:
            spans.append((i, close))
            i = close
    return spans


def _rule4_segment(seg):
    """Apply rule 4 to a stretch of text that contains no code spans."""
    out = []
    i = 0
    n = len(seg)
    while i < n:
        c = seg[i]
        if c in _TOKEN_CHARS or (c == "\\" and i + 1 < n and seg[i + 1] == "_"):
            j = i
            buf = []
            escaped = False
            while j < n:
                cj = seg[j]
                if cj in _TOKEN_CHARS:
                    buf.append(cj)
                    j += 1
                elif cj == "\\" and j + 1 < n and seg[j + 1] == "_":
                    buf.append("_")
                    escaped = True
                    j += 2
                else:
                    break
            if escaped:
                out.append("`" + "".join(buf) + "`")
            else:
                out.append(seg[i:j])
            i = j
        elif c == "\\" and i + 1 < n and seg[i + 1] == "\\":
            # An escaped backslash is literal text, so the backslash that
            # follows it cannot start a "\_" escape.
            out.append("\\\\")
            i += 2
        else:
            out.append(c)
            i += 1
    return "".join(out)


def apply_rule4(s):
    """Wrap escaped-underscore tokens in backticks, skipping code spans."""
    spans = code_spans(s)
    if not spans:
        return _rule4_segment(s)
    out = []
    pos = 0
    for start, end in spans:
        out.append(_rule4_segment(s[pos:start]))
        out.append(s[start:end])
        pos = end
    out.append(_rule4_segment(s[pos:]))
    return "".join(out)


# ---------------------------------------------------------------------------
# Pipe tables
# ---------------------------------------------------------------------------


def is_table_row(content):
    """True if *content* starts at column 0 and ends with "|"."""
    s = content.rstrip(" \t")
    return len(s) >= 2 and s.startswith("|") and s.endswith("|")


def split_cells(content):
    """Split a table row into raw cell texts.

    ``\\|`` and pipes inside backtick code spans are content, not separators.
    """
    s = content.rstrip(" \t")
    inner = s[1:-1]
    cells = []
    buf = []
    i = 0
    n = len(inner)
    while i < n:
        c = inner[i]
        if c == "\\" and i + 1 < n and inner[i + 1] == "|":
            buf.append("\\|")
            i += 2
            continue
        if c == "`":
            j = i
            while j < n and inner[j] == "`":
                j += 1
            run = j - i
            k = j
            close = -1
            while k < n:
                if inner[k] == "`":
                    m = k
                    while m < n and inner[m] == "`":
                        m += 1
                    if m - k == run:
                        close = m
                        break
                    k = m
                else:
                    k += 1
            if close == -1:
                buf.append(inner[i:j])
                i = j
            else:
                buf.append(inner[i:close])
                i = close
            continue
        if c == "|":
            cells.append("".join(buf))
            buf = []
            i += 1
            continue
        buf.append(c)
        i += 1
    cells.append("".join(buf))
    return cells


_SEP_CELL_RE = re.compile(r"^:?-+:?$")


def is_separator_row(content):
    """True if *content* is a table separator row (dashes with optional ":")."""
    if not is_table_row(content):
        return False
    cells = split_cells(content)
    if not cells:
        return False
    return all(_SEP_CELL_RE.match(cell.strip()) for cell in cells)


def _alignment(cell):
    """Return the alignment of a separator cell: left/right/center/None."""
    text = cell.strip()
    left = text.startswith(":")
    right = text.endswith(":")
    if left and right:
        return "center"
    if left:
        return "left"
    if right:
        return "right"
    return None


def _min_content_width(alignment):
    """Content width a separator cell needs: one dash plus its ":" markers."""
    if alignment == "center":
        return 3
    if alignment in ("left", "right"):
        return 2
    return 1


def _render_separator_cell(alignment, width):
    """Dashes filling *width*, keeping the alignment markers."""
    if alignment == "center":
        return ":" + "-" * (width - 2) + ":"
    if alignment == "left":
        return ":" + "-" * (width - 1)
    if alignment == "right":
        return "-" * (width - 1) + ":"
    return "-" * width


def format_table(row_contents, row_raw, eol):
    """Format a run of table rows.

    *row_contents* are the rule-4-applied row texts, *row_raw* the original
    ``(content, ending)`` pairs.  Returns the output ``(content, ending)``
    pairs.

    Column width is the longest cell text in the column plus two (one space of
    padding on each side); every cell, including the last, is padded so all
    ``|`` line up.  The separator row is not cell text: it is regenerated as
    dashes filling the column width, keeping its alignment markers, which
    raise the column's minimum width (by one character for ``:---``/``---:``
    and by two for ``:---:``).  Ragged rows are copied verbatim.
    """
    parsed = [split_cells(text) for text in row_contents]
    ncols = len(parsed[0])

    # Row 1 is the separator row; if it is ragged there is no alignment info.
    sep_alignments = None
    if len(parsed[1]) == ncols:
        sep_alignments = [_alignment(cell) for cell in parsed[1]]

    widths = [1] * ncols
    for idx, cells in enumerate(parsed):
        if idx == 1 or len(cells) != ncols:
            continue
        for j, cell in enumerate(cells):
            text = cell.strip()
            if len(text) > widths[j]:
                widths[j] = len(text)
    for j in range(ncols):
        if sep_alignments is not None:
            widths[j] = max(widths[j], _min_content_width(sep_alignments[j]))

    out = []
    for idx, (cells, r4_text, (orig_content, ending)) in enumerate(
            zip(parsed, row_contents, row_raw)):
        if idx == 1 and sep_alignments is not None:
            parts = [" " + _render_separator_cell(sep_alignments[j], widths[j]) + " "
                     for j in range(ncols)]
            out.append(("|" + "|".join(parts) + "|", _ending_for(ending, eol)))
            continue
        if len(cells) != ncols:
            # Ragged row: copied verbatim (rule 4 may still have rewritten it).
            if r4_text == orig_content:
                out.append((orig_content, ending))
            else:
                out.append((r4_text.rstrip(), _ending_for(ending, eol)))
            continue
        parts = [" " + cell.strip().ljust(widths[j]) + " "
                 for j, cell in enumerate(cells)]
        out.append(("|" + "|".join(parts) + "|", _ending_for(ending, eol)))
    return out


# ---------------------------------------------------------------------------
# Lists
# ---------------------------------------------------------------------------

_BULLET_RE = re.compile(
    r"^(?P<indent>[ \t]*)(?P<marker>[-+*])(?:(?P<spaces>[ \t]+)(?P<rest>.*))?$")
_NUMBER_RE = re.compile(
    r"^(?P<indent>[ \t]*)(?P<marker>\d+[.)])(?:(?P<spaces>[ \t]+)(?P<rest>.*))?$")
_THEMATIC_BREAK_RE = re.compile(r"^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$")

NESTING_STEP = 4
BULLET_COL = 2
NUMBER_COL = 1


def _col(s):
    """Column at the end of *s*, expanding tabs to 4-column stops."""
    col = 0
    for ch in s:
        col = col + 1 if ch != "\t" else col + (4 - col % 4)
    return col


def leading_ws(s):
    """Return the leading whitespace of *s*."""
    return s[:len(s) - len(s.lstrip(" \t"))]


def match_list_marker(content):
    """Return ``(kind, marker_col, content_col, rest)`` or None."""
    if content.strip() == "":
        return None
    if _THEMATIC_BREAK_RE.match(content):
        # "---", "* * *": a thematic break, not a list item.
        return None
    m = _BULLET_RE.match(content)
    if m:
        kind = "bullet"
    else:
        m = _NUMBER_RE.match(content)
        if not m:
            return None
        kind = "numbered"
    indent = m.group("indent")
    marker = m.group("marker")
    spaces = m.group("spaces") or ""
    rest = m.group("rest") or ""
    marker_col = _col(indent)
    if spaces:
        content_col = _col(indent + marker + spaces)
    else:
        content_col = marker_col + len(marker) + 1
    return kind, marker_col, content_col, rest


# ---------------------------------------------------------------------------
# The cleaner
# ---------------------------------------------------------------------------


def clean(text, numbering="increment"):
    """Return the cleaned form of *text*.

    *numbering* is ``"increment"`` (1., 2., 3. ...) or ``"one"`` (1. everywhere).
    """
    if numbering not in ("increment", "one"):
        raise ValueError("numbering must be 'increment' or 'one'")

    raw_lines = split_lines(text)
    eol = dominant_eol(raw_lines)
    contents = [content for content, _ in raw_lines]
    fenced = fenced_flags(contents)
    # Rule 4 is applied to every non-fenced line up front; the structural
    # passes below work on the rule-4-applied text.
    r4 = [content if is_fenced else apply_rule4(content)
          for content, is_fenced in zip(contents, fenced)]

    out = []
    stack = []      # open list items, deepest last
    counters = []   # per-level numbering counters

    def emit_rule4(idx):
        """Emit line *idx* untouched, or as a rule-4-rewritten line."""
        if r4[idx] == contents[idx]:
            out.append((contents[idx], raw_lines[idx][1]))
        else:
            out.append((r4[idx].rstrip(), _ending_for(raw_lines[idx][1], eol)))

    def owner_of(indent_col):
        """Index in *stack* of the item a line at *indent_col* belongs to."""
        for depth_idx in range(len(stack) - 1, -1, -1):
            if indent_col >= stack[depth_idx]["in_content"]:
                return depth_idx
        return None

    n = len(raw_lines)
    i = 0
    while i < n:
        if fenced[i]:
            # A fence is a new non-list block unless it is indented inside an
            # open item, in which case it belongs to that item.
            if owner_of(_col(leading_ws(contents[i]))) is None:
                stack.clear()
                counters.clear()
            out.append((contents[i], raw_lines[i][1]))
            i += 1
            continue

        content = r4[i]

        # --- pipe tables (column 0 only) ---
        if (is_table_row(content) and i + 1 < n and not fenced[i + 1]
                and is_separator_row(r4[i + 1])):
            j = i
            while j < n and not fenced[j] and is_table_row(r4[j]):
                j += 1
            out.extend(format_table(r4[i:j], raw_lines[i:j], eol))
            stack.clear()
            counters.clear()
            i = j
            continue

        # --- list item marker ---
        marker = match_list_marker(content)
        if marker is not None:
            kind, marker_col_in, content_col_in, rest = marker
            # Depth relative to the previous item's content column: an item
            # whose marker is at/past it is a child, otherwise the stack is
            # popped until an ancestor (or no item at all) remains.
            while stack and stack[-1]["threshold"] > marker_col_in:
                stack.pop()
            depth = stack[-1]["depth"] + 1 if stack else 0
            marker_col_out = (BULLET_COL if kind == "bullet" else NUMBER_COL) \
                + NESTING_STEP * depth
            if kind == "bullet":
                marker_out = "* "
            else:
                if numbering == "one":
                    num = 1
                else:
                    while len(counters) <= depth:
                        counters.append(0)
                    counters[depth] += 1
                    num = counters[depth]
                    del counters[depth + 1:]
                marker_out = "%d. " % num
            out_content_col = marker_col_out + len(marker_out)
            rest = rest.rstrip()
            if rest:
                line_out = " " * marker_col_out + marker_out + rest
            else:
                line_out = (" " * marker_col_out + marker_out).rstrip()
            out.append((line_out, _ending_for(raw_lines[i][1], eol)))
            # A child marker sits NESTING_STEP columns right of its parent's
            # marker.  A numbered item with a 3+ digit number has a content
            # column past that step, so the child threshold is capped at the
            # step; otherwise the next run would not see its own children.
            stack.append({
                "depth": depth,
                "in_marker": marker_col_in,
                "in_content": content_col_in,
                "out_content": out_content_col,
                "threshold": min(content_col_in, marker_col_in + NESTING_STEP),
            })
            i += 1
            continue

        # --- blank line: untouched, and it does not reset the list ---
        if content.strip() == "":
            out.append((contents[i], raw_lines[i][1]))
            i += 1
            continue

        # --- continuation line of the previous item ---
        # A non-marker line indented to or past an item's content column
        # belongs to the deepest such item; anything shallower closes it.
        owner = owner_of(_col(leading_ws(content)))
        if owner is not None:
            del stack[owner + 1:]
            body = content.strip()
            line_out = " " * stack[owner]["out_content"] + body
            out.append((line_out, _ending_for(raw_lines[i][1], eol)))
            i += 1
            continue

        # --- anything else: a new non-list block, pass through ---
        stack.clear()
        counters.clear()
        emit_rule4(i)
        i += 1

    return "".join(content + ending for content, ending in out)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def _build_parser():
    parser = argparse.ArgumentParser(
        prog="mdclean",
        description="Line-based Markdown cleaner: rewrite lists, pipe tables "
                    "and escaped-underscore identifiers; copy every other "
                    "line byte-for-byte.",
    )
    parser.add_argument("--check", action="store_true",
                        help="print the names of files that would change; "
                             "change nothing; exit 1 if any would change")
    parser.add_argument("-i", "--in-place", dest="in_place", action="store_true",
                        help="rewrite files in place")
    parser.add_argument("--numbering", choices=("increment", "one"),
                        default="increment",
                        help="numbered list numbering mode (default: increment)")
    parser.add_argument("files", nargs="*", metavar="FILE",
                        help="files to clean; '-' or no FILE means stdin")
    return parser


def main(argv=None):
    """Run the mdclean CLI.  Returns the process exit code."""
    parser = _build_parser()
    args = parser.parse_args(argv)

    if args.check and args.in_place:
        parser.error("-i/--in-place cannot be combined with --check")
    files = list(args.files) or ["-"]
    if len(files) > 1 and not (args.in_place or args.check):
        parser.error("multiple files require -i/--in-place or --check")
    if args.in_place and any(path == "-" for path in files):
        parser.error("-i/--in-place cannot be used with stdin")

    # Validate every path before touching anything.
    for path in files:
        if path == "-":
            continue
        if os.path.isdir(path):
            print("mdclean: %s: is a directory" % path, file=sys.stderr)
            return USAGE_ERROR
        if not os.path.exists(path):
            print("mdclean: %s: no such file" % path, file=sys.stderr)
            return USAGE_ERROR

    exit_code = 0
    for path in files:
        name = "<stdin>" if path == "-" else path
        try:
            if path == "-":
                data = sys.stdin.buffer.read()
            else:
                with open(path, "rb") as fh:
                    data = fh.read()
        except OSError as exc:
            print("mdclean: %s: %s" % (name, exc), file=sys.stderr)
            return USAGE_ERROR

        text = data.decode("utf-8", "surrogateescape")
        cleaned = clean(text, numbering=args.numbering)
        out_bytes = cleaned.encode("utf-8", "surrogateescape")
        changed = out_bytes != data

        if args.check:
            if changed:
                print(name)
                exit_code = 1
        elif args.in_place:
            if changed:
                try:
                    with open(path, "wb") as fh:
                        fh.write(out_bytes)
                except OSError as exc:
                    print("mdclean: %s: %s" % (name, exc), file=sys.stderr)
                    return USAGE_ERROR
        else:
            sys.stdout.buffer.write(out_bytes)
            sys.stdout.buffer.flush()
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
