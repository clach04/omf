"""Tests for mdclean.py (stdlib unittest; pytest-compatible).

Run with:  py -m pytest tests/test_mdclean.py
       or:  py tests/test_mdclean.py
"""

import io
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import mdclean  # noqa: E402


# ---------------------------------------------------------------------------
# Rule 4: escaped-underscore identifiers
# ---------------------------------------------------------------------------


class TestRule4(unittest.TestCase):
    def test_escaped_identifier_wrapped(self):
        self.assertEqual(mdclean.apply_rule4("see II\\_API\\_LOG here"),
                         "see `II_API_LOG` here")

    def test_single_escape(self):
        self.assertEqual(mdclean.apply_rule4("x\\_y"), "`x_y`")

    def test_bare_underscores_untouched(self):
        self.assertEqual(mdclean.apply_rule4("II_API_LOG stays bare"),
                         "II_API_LOG stays bare")

    def test_plain_words_untouched(self):
        self.assertEqual(mdclean.apply_rule4("plain text here"),
                         "plain text here")

    def test_mixed_escaped_and_bare(self):
        self.assertEqual(mdclean.apply_rule4("a\\_b c_d"), "`a_b` c_d")

    def test_maximal_token_boundary(self):
        self.assertEqual(mdclean.apply_rule4("set x\\_y to 1"),
                         "set `x_y` to 1")

    def test_token_starting_with_underscore(self):
        self.assertEqual(mdclean.apply_rule4("\\_priv"), "`_priv`")

    def test_digits_in_token(self):
        self.assertEqual(mdclean.apply_rule4("v1\\_2"), "`v1_2`")

    def test_skips_code_spans(self):
        self.assertEqual(mdclean.apply_rule4("`II\\_API\\_LOG` in code"),
                         "`II\\_API\\_LOG` in code")

    def test_code_span_and_prose(self):
        self.assertEqual(mdclean.apply_rule4("`keep\\_me` and fix\\_me"),
                         "`keep\\_me` and `fix_me`")

    def test_escaped_underscore_after_code_span(self):
        self.assertEqual(mdclean.apply_rule4("`code` then a\\_b"),
                         "`code` then `a_b`")

    def test_escaped_backslash_does_not_escape(self):
        self.assertEqual(mdclean.apply_rule4("a\\\\_b"), "a\\\\_b")

    def test_already_backticked_identifier_unchanged(self):
        # An already-cleaned identifier contains no escape: idempotent.
        self.assertEqual(mdclean.apply_rule4("`II_API_LOG`"), "`II_API_LOG`")

    def test_idempotent(self):
        once = mdclean.apply_rule4("see II\\_API\\_LOG and `x\\_y`")
        self.assertEqual(mdclean.apply_rule4(once), once)

    def test_double_backtick_code_span(self):
        self.assertEqual(mdclean.apply_rule4("``a ` b\\_c`` and d\\_e"),
                         "``a ` b\\_c`` and `d_e`")


# ---------------------------------------------------------------------------
# Bullets and numbered items
# ---------------------------------------------------------------------------


class TestLists(unittest.TestCase):
    def test_bullet_canonical(self):
        self.assertEqual(mdclean.clean("- one\n"), "  * one\n")

    def test_all_bullet_markers_canonical(self):
        for marker in ("-", "+", "*"):
            self.assertEqual(mdclean.clean("%s one\n" % marker), "  * one\n")

    def test_numbered_canonical(self):
        self.assertEqual(mdclean.clean("1. one\n"), " 1. one\n")

    def test_paren_marker_canonical(self):
        self.assertEqual(mdclean.clean("1) one\n"), " 1. one\n")

    def test_numbering_increment_default(self):
        src = "1. a\n1. b\n1. c\n"
        self.assertEqual(mdclean.clean(src), " 1. a\n 2. b\n 3. c\n")

    def test_numbering_increment_explicit(self):
        src = "1. a\n7. b\n"
        self.assertEqual(mdclean.clean(src, numbering="increment"),
                         " 1. a\n 2. b\n")

    def test_numbering_one(self):
        src = "1. a\n1. b\n1. c\n"
        self.assertEqual(mdclean.clean(src, numbering="one"),
                         " 1. a\n 1. b\n 1. c\n")

    def test_numbering_resets_on_non_list_block(self):
        src = "1. a\n1. b\n\npara\n\n1. c\n"
        self.assertEqual(mdclean.clean(src),
                         " 1. a\n 2. b\n\npara\n\n 1. c\n")

    def test_blank_line_does_not_reset_counters(self):
        src = "1. a\n\n1. b\n"
        self.assertEqual(mdclean.clean(src), " 1. a\n\n 2. b\n")

    def test_continuation_line_depth0(self):
        src = "- one\n  continuation\n"
        self.assertEqual(mdclean.clean(src), "  * one\n    continuation\n")

    def test_continuation_line_numbered_depth0(self):
        src = "1. one\n   continuation\n"
        self.assertEqual(mdclean.clean(src), " 1. one\n    continuation\n")

    def test_continuation_aligned_to_content_column(self):
        src = "- one\n      deep continuation\n"
        self.assertEqual(mdclean.clean(src), "  * one\n    deep continuation\n")

    def test_empty_item_has_no_trailing_whitespace(self):
        self.assertEqual(mdclean.clean("-\n"), "  *\n")

    def test_rewritten_line_has_no_trailing_whitespace(self):
        self.assertEqual(mdclean.clean("- one   \n"), "  * one\n")

    def test_thematic_break_is_not_a_list(self):
        for src in ("---\n", "* * *\n", "___\n"):
            self.assertEqual(mdclean.clean(src), src)

    def test_nested_bullets(self):
        src = "- a\n  - b\n    - c\n"
        self.assertEqual(mdclean.clean(src),
                         "  * a\n      * b\n          * c\n")

    def test_nested_numbered(self):
        src = "1. a\n   1. b\n      1. c\n"
        self.assertEqual(mdclean.clean(src),
                         " 1. a\n     1. b\n         1. c\n")

    def test_nested_numbering_per_level(self):
        src = "1. a\n   1. x\n   1. y\n1. b\n"
        self.assertEqual(mdclean.clean(src),
                         " 1. a\n     1. x\n     2. y\n 2. b\n")

    def test_nested_numbering_one_at_every_depth(self):
        src = "1. a\n   1. x\n   1. y\n1. b\n"
        self.assertEqual(mdclean.clean(src, numbering="one"),
                         " 1. a\n     1. x\n     1. y\n 1. b\n")

    def test_two_space_nesting_reindented_to_four(self):
        src = "- a\n  - b\n"
        self.assertEqual(mdclean.clean(src), "  * a\n      * b\n")

    def test_mixed_bullet_then_numbered_child(self):
        src = "- a\n  1. b\n"
        self.assertEqual(mdclean.clean(src), "  * a\n     1. b\n")

    def test_mixed_numbered_then_bullet_child(self):
        src = "1. a\n   - b\n"
        self.assertEqual(mdclean.clean(src), " 1. a\n      * b\n")

    def test_continuation_of_nested_item(self):
        src = "- a\n  - b\n    cont\n"
        self.assertEqual(mdclean.clean(src),
                         "  * a\n      * b\n        cont\n")

    def test_continuation_back_to_outer_item(self):
        src = "- a\n  - b\n  outer cont\n"
        self.assertEqual(mdclean.clean(src),
                         "  * a\n      * b\n    outer cont\n")

    def test_deep_numbered_three_digits(self):
        src = "".join("%d. item\n" % n for n in range(1, 101))
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[0], " 1. item")
        self.assertEqual(out[98], " 99. item")
        self.assertEqual(out[99], " 100. item")

    def test_child_after_three_digit_parent(self):
        src = "".join("%d. item\n" % n for n in range(1, 100))
        src += "99. parent\n    - child\n"
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[-2], " 100. parent")
        self.assertEqual(out[-1], "      * child")

    def test_blockquote_passes_through(self):
        src = "> - a\n> - b\n"
        self.assertEqual(mdclean.clean(src), src)

    def test_indented_table_passes_through(self):
        src = "- a\n  | a | b |\n  |---|---|\n  | 1 | 2 |\n"
        out = mdclean.clean(src)
        # The table rows are continuation lines of the item: indented, not
        # re-padded.
        self.assertEqual(out, "  * a\n    | a | b |\n    |---|---|\n    | 1 | 2 |\n")


# ---------------------------------------------------------------------------
# Pipe tables
# ---------------------------------------------------------------------------


class TestTables(unittest.TestCase):
    def test_basic_table(self):
        src = "| a | b |\n|---|---|\n| 1 | 2 |\n"
        self.assertEqual(mdclean.clean(src),
                         "| a | b |\n| - | - |\n| 1 | 2 |\n")

    def test_column_width_longest_plus_two(self):
        src = "| name | x |\n|---|---|\n| a | bbbb |\n"
        self.assertEqual(
            mdclean.clean(src),
            "| name | x    |\n| ---- | ---- |\n| a    | bbbb |\n")

    def test_all_pipes_align(self):
        src = "| h1 | header2 |\n|----|---------|\n| a | b |\n"
        out = mdclean.clean(src).splitlines()
        positions = [frozenset(i for i, ch in enumerate(line) if ch == "|")
                     for line in out]
        self.assertEqual(len(set(positions)), 1)
        self.assertEqual(len(positions[0]), 3)

    def test_last_cell_padded(self):
        src = "| a | b |\n|---|---|\n| 1 | 22 |\n"
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[2], "| 1 | 22 |")
        self.assertEqual(out[0], "| a | b  |")

    def test_separator_regenerated_from_width(self):
        # The separator row is dashes filling the column width, not cell text.
        src = "| a | b |\n|---|---|\n| 1 | 2 |\n"
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[1], "| - | - |")

    def test_alignment_markers_kept_and_raise_min_width(self):
        src = "| a | b | c |\n|:---|:---:|---:|\n| 1 | 2 | 3 |\n"
        out = mdclean.clean(src).splitlines()
        # ":" markers keep the column at 2/3/2 content chars minimum.
        self.assertEqual(out[0], "| a  | b   | c  |")
        self.assertEqual(out[1], "| :- | :-: | -: |")
        self.assertEqual(out[2], "| 1  | 2   | 3  |")

    def test_alignment_markers_counted_in_width(self):
        src = "| long header | b | c |\n|:---|---:|---|\n| 1 | 2 | 3 |\n"
        out = mdclean.clean(src).splitlines()
        # long header is 11 chars -> content width 11; alignment markers fit.
        self.assertEqual(out[1], "| :---------- | -: | - |")

    def test_escaped_pipe_is_content(self):
        src = "| a\\|b | c |\n|---|---|\n| 1 | 2 |\n"
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[0], "| a\\|b | c |")
        self.assertEqual(out[1], "| ---- | - |")
        self.assertEqual(out[2], "| 1    | 2 |")

    def test_pipe_inside_code_span_is_content(self):
        src = "| `a|b` | c |\n|---|---|\n| 1 | 2 |\n"
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[0], "| `a|b` | c |")
        self.assertEqual(out[1], "| ----- | - |")

    def test_ragged_row_copied_verbatim(self):
        src = "| a | b |\n|---|---|\n| 1 |\n| 2 | 3 |\n"
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[0], "| a | b |")
        self.assertEqual(out[2], "| 1 |")
        self.assertEqual(out[3], "| 2 | 3 |")

    def test_ragged_row_does_not_widen_columns(self):
        src = "| a | b |\n|---|---|\n| 1 | 2 | 3 |\n| x | y |\n"
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[0], "| a | b |")
        self.assertEqual(out[2], "| 1 | 2 | 3 |")
        self.assertEqual(out[3], "| x | y |")

    def test_ragged_separator_row_does_not_break_table(self):
        src = "| a | b |\n|---|\n| 1 | 2 |\n"
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[0], "| a | b |")
        self.assertEqual(out[1], "|---|")
        self.assertEqual(out[2], "| 1 | 2 |")

    def test_trailing_spaces_after_final_pipe_allowed(self):
        src = "| a | b |  \n|---|---|\n| 1 | 2 |\n"
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[0], "| a | b |")
        self.assertEqual(out[1], "| - | - |")
        self.assertEqual(out[2], "| 1 | 2 |")

    def test_table_without_separator_row_passes_through(self):
        src = "| a | b |\n| 1 | 2 |\n"
        self.assertEqual(mdclean.clean(src), src)

    def test_single_row_is_not_a_table(self):
        src = "| a | b |\n"
        self.assertEqual(mdclean.clean(src), src)

    def test_separator_row_only(self):
        src = "| a | b |\n|---|---|\n"
        self.assertEqual(mdclean.clean(src),
                         "| a | b |\n| - | - |\n")

    def test_table_followed_by_prose(self):
        src = "| a | b |\n|---|---|\n| 1 | 2 |\n\ntext\n"
        self.assertEqual(mdclean.clean(src),
                         "| a | b |\n| - | - |\n| 1 | 2 |\n\ntext\n")

    def test_crlf_table(self):
        src = "| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n"
        out = mdclean.clean(src)
        self.assertEqual(out, "| a | b |\r\n| - | - |\r\n| 1 | 2 |\r\n")

    def test_rule4_applied_in_table_cells(self):
        src = "| key | v |\n|---|---|\n| II\\_API\\_LOG | 1 |\n"
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[2], "| `II_API_LOG` | 1 |")


# ---------------------------------------------------------------------------
# Fenced code blocks
# ---------------------------------------------------------------------------


class TestFences(unittest.TestCase):
    def test_backtick_fence_untouched(self):
        src = "```\n- not a list\n| a | b |\n```\n"
        self.assertEqual(mdclean.clean(src), src)

    def test_tilde_fence_untouched(self):
        src = "~~~\n- not a list\n~~~\n"
        self.assertEqual(mdclean.clean(src), src)

    def test_four_backtick_fence_untouched(self):
        src = "````\n- not a list\n````\n"
        self.assertEqual(mdclean.clean(src), src)

    def test_unclosed_fence_runs_to_eof(self):
        src = "```\n- not a list\n| a | b |\n"
        self.assertEqual(mdclean.clean(src), src)

    def test_rule4_skipped_inside_fence(self):
        src = "```\nII\\_API\\_LOG\n```\n"
        self.assertEqual(mdclean.clean(src), src)

    def test_fence_with_info_string(self):
        src = "```python\n- not a list\n```\n"
        self.assertEqual(mdclean.clean(src), src)

    def test_list_after_fence_resets_numbering(self):
        src = "1. a\n1. b\n```\nx\n```\n1. c\n"
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[0], " 1. a")
        self.assertEqual(out[1], " 2. b")
        self.assertEqual(out[5], " 1. c")

    def test_fence_inside_item_is_a_continuation(self):
        src = "- a\n  ```\n  - code\n  ```\n- b\n"
        out = mdclean.clean(src).splitlines()
        self.assertEqual(out[0], "  * a")
        self.assertEqual(out[2], "  - code")
        self.assertEqual(out[4], "  * b")


# ---------------------------------------------------------------------------
# Line endings, final newline, encoding
# ---------------------------------------------------------------------------


class TestEndings(unittest.TestCase):
    def test_lf_preserved(self):
        self.assertEqual(mdclean.clean("- a\n- b\n"), "  * a\n  * b\n")

    def test_crlf_preserved(self):
        self.assertEqual(mdclean.clean("- a\r\n- b\r\n"),
                         "  * a\r\n  * b\r\n")

    def test_final_newline_absent_preserved(self):
        self.assertEqual(mdclean.clean("- a"), "  * a")

    def test_final_newline_present_preserved(self):
        self.assertEqual(mdclean.clean("- a\n"), "  * a\n")

    def test_empty_input(self):
        self.assertEqual(mdclean.clean(""), "")

    def test_untouched_line_keeps_trailing_whitespace(self):
        self.assertEqual(mdclean.clean("text   \n"), "text   \n")

    def test_no_trailing_newline_added(self):
        out = mdclean.clean("text")
        self.assertFalse(out.endswith("\n"))


# ---------------------------------------------------------------------------
# Idempotency
# ---------------------------------------------------------------------------


IDEMPOTENCY_CORPUS = [
    "- one\n  cont\n  - nested\n1. a\n1. b\n\n1. c\n",
    "| name | x |\n|:---|---:|\n| a | bbbb |\n| rag |\n",
    "see II\\_API\\_LOG and `code\\_x`\n",
    "```\n- a\nII\\_X\n```\n- b\n",
    "- a\n  ```\n  - code\n  ```\n- b\n",
    "1. a\n   1. x\n   1. y\n1. b\n",
    "> - a\n> - b\n",
    "- a\n\n- b\n",
    "text\n\n- a\n  cont\n  - b\n\npara\n",
    "---\n\n* * *\n",
    "| a\\|b | `c|d` |\n|---|---|\n| 1 | 2 |\n",
]


class TestIdempotency(unittest.TestCase):
    def test_corpus(self):
        for src in IDEMPOTENCY_CORPUS:
            for numbering in ("increment", "one"):
                once = mdclean.clean(src, numbering=numbering)
                twice = mdclean.clean(once, numbering=numbering)
                self.assertEqual(once, twice,
                                 "not idempotent (%s): %r" % (numbering, src))

    def test_crlf_corpus(self):
        for src in IDEMPOTENCY_CORPUS:
            crlf = src.replace("\n", "\r\n")
            once = mdclean.clean(crlf)
            self.assertEqual(once, mdclean.clean(once))


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


class TestCLI(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="mdclean-test-")

    def tearDown(self):
        for root, dirs, files in os.walk(self.tmp, topdown=False):
            for name in files:
                os.remove(os.path.join(root, name))
            for name in dirs:
                os.rmdir(os.path.join(root, name))
        os.rmdir(self.tmp)

    def _write(self, name, data):
        path = os.path.join(self.tmp, name)
        with open(path, "wb") as fh:
            fh.write(data)
        return path

    def _run(self, argv):
        return mdclean.main(argv)

    def _run_captured(self, argv):
        """Run main() and return (exit_code, stdout_text)."""
        buf = io.StringIO()
        old = sys.stdout
        sys.stdout = buf
        try:
            code = self._run(argv)
        finally:
            sys.stdout = old
        return code, buf.getvalue()

    def test_single_file_stdout(self):
        path = self._write("a.md", b"- one\n")
        stdout = io.BytesIO()
        old = sys.stdout
        sys.stdout = type("S", (), {"buffer": stdout})()
        try:
            code = self._run([path])
        finally:
            sys.stdout = old
        self.assertEqual(code, 0)
        self.assertEqual(stdout.getvalue(), b"  * one\n")

    def test_in_place(self):
        path = self._write("a.md", b"- one\n")
        self.assertEqual(self._run(["-i", path]), 0)
        with open(path, "rb") as fh:
            self.assertEqual(fh.read(), b"  * one\n")

    def test_check_reports_changed_file(self):
        path = self._write("a.md", b"- one\n")
        code, out = self._run_captured(["--check", path])
        self.assertEqual(code, 1)
        self.assertEqual(out.strip(), path)

    def test_check_unchanged_file_exits_zero(self):
        path = self._write("a.md", b"  * one\n")
        code, out = self._run_captured(["--check", path])
        self.assertEqual(code, 0)
        self.assertEqual(out, "")

    def test_check_reports_each_changed_file(self):
        a = self._write("a.md", b"- a\n")
        b = self._write("b.md", b"  * b\n")
        c = self._write("c.md", b"- c\n")
        code, out = self._run_captured(["--check", a, b, c])
        self.assertEqual(code, 1)
        self.assertEqual(out.splitlines(), [a, c])

    def test_check_changes_nothing(self):
        path = self._write("a.md", b"- one\n")
        code, _ = self._run_captured(["--check", path])
        self.assertEqual(code, 1)
        with open(path, "rb") as fh:
            self.assertEqual(fh.read(), b"- one\n")

    def test_check_and_in_place_is_usage_error(self):
        path = self._write("a.md", b"- one\n")
        with self.assertRaises(SystemExit) as ctx:
            self._run(["--check", "-i", path])
        self.assertEqual(ctx.exception.code, 2)

    def test_multiple_files_require_in_place_or_check(self):
        a = self._write("a.md", b"- a\n")
        b = self._write("b.md", b"- b\n")
        with self.assertRaises(SystemExit) as ctx:
            self._run([a, b])
        self.assertEqual(ctx.exception.code, 2)

    def test_multiple_files_with_in_place(self):
        a = self._write("a.md", b"- a\n")
        b = self._write("b.md", b"- b\n")
        self.assertEqual(self._run(["-i", a, b]), 0)
        for path, expected in ((a, b"  * a\n"), (b, b"  * b\n")):
            with open(path, "rb") as fh:
                self.assertEqual(fh.read(), expected)

    def test_directory_argument_is_error(self):
        self.assertEqual(self._run([self.tmp]), 2)

    def test_missing_file_is_error(self):
        self.assertEqual(self._run([os.path.join(self.tmp, "nope.md")]), 2)

    def test_numbering_one(self):
        path = self._write("a.md", b"1. a\n1. b\n")
        self.assertEqual(self._run(["-i", "--numbering", "one", path]), 0)
        with open(path, "rb") as fh:
            self.assertEqual(fh.read(), b" 1. a\n 1. b\n")

    def test_crlf_file_preserved_in_place(self):
        path = self._write("a.md", b"- one\r\n- two\r\n")
        self.assertEqual(self._run(["-i", path]), 0)
        with open(path, "rb") as fh:
            self.assertEqual(fh.read(), b"  * one\r\n  * two\r\n")

    def test_surrogateescape_bytes_preserved(self):
        raw = b"- one \xff\xfe\n"
        path = self._write("a.md", raw)
        self.assertEqual(self._run(["-i", path]), 0)
        with open(path, "rb") as fh:
            self.assertEqual(fh.read(), b"  * one \xff\xfe\n")

    def test_dash_is_stdin(self):
        buf = io.BytesIO(b"- one\n")
        out = io.BytesIO()
        old_in, old_out = sys.stdin, sys.stdout
        sys.stdin = type("S", (), {"buffer": buf})()
        sys.stdout = type("S", (), {"buffer": out})()
        try:
            code = self._run(["-"])
        finally:
            sys.stdin, sys.stdout = old_in, old_out
        self.assertEqual(code, 0)
        self.assertEqual(out.getvalue(), b"  * one\n")

    def test_dash_cannot_be_in_place(self):
        with self.assertRaises(SystemExit) as ctx:
            self._run(["-i", "-"])
        self.assertEqual(ctx.exception.code, 2)


class TestMisc(unittest.TestCase):
    def test_rule4_in_nested_list_item(self):
        src = "- a\n  - II\\_API\\_LOG\n"
        self.assertEqual(mdclean.clean(src),
                         "  * a\n      * `II_API_LOG`\n")

    def test_rule4_in_continuation_line(self):
        src = "- a\n  see II\\_API\\_LOG\n"
        self.assertEqual(mdclean.clean(src),
                         "  * a\n    see `II_API_LOG`\n")

    def test_table_at_end_of_file_without_newline(self):
        src = "| a | b |\n|---|---|\n| 1 | 2 |"
        self.assertEqual(mdclean.clean(src),
                         "| a | b |\n| - | - |\n| 1 | 2 |")

    def test_list_without_final_newline(self):
        self.assertEqual(mdclean.clean("- one"), "  * one")

    def test_numbering_mode_must_be_valid(self):
        with self.assertRaises(ValueError):
            mdclean.clean("- a\n", numbering="bogus")


if __name__ == "__main__":
    unittest.main()
