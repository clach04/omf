/* Tests for mdclean.js (plain Node script, no dependencies).
 *
 * Run with:  node tests/test_mdclean.js
 *
 * Ports the cases from tests/test_mdclean.py, plus a differential check that
 * runs the same inputs through mdclean.py (skipped when Python is not found).
 *
 * The test cases are collected into globalThis.mdcleanTests so an HTML test
 * runner could load this file too; the Node-only parts (require, child_process)
 * are guarded.
 */
(function (global) {
  "use strict";

  var isNode = typeof module === "object" && module && typeof require === "function";
  var mdclean = isNode ? require("../mdclean.js") : global.mdclean;

  // -------------------------------------------------------------------------
  // Tiny test harness (hand-rolled asserts)
  // -------------------------------------------------------------------------

  var tests = [];
  var failures = [];

  function test(name, fn) {
    tests.push({ name: name, fn: fn });
  }

  function fail(msg) {
    throw new Error(msg);
  }

  function show(v) {
    return JSON.stringify(v);
  }

  function assertEqual(actual, expected, msg) {
    if (actual !== expected) {
      fail((msg ? msg + ": " : "") + "expected " + show(expected) +
           " but got " + show(actual));
    }
  }

  function assertTrue(cond, msg) {
    if (!cond) fail(msg || "expected truthy");
  }

  function assertThrows(fn, msg) {
    var threw = false;
    try {
      fn();
    } catch (e) {
      threw = true;
    }
    if (!threw) fail(msg || "expected an exception");
  }

  // -------------------------------------------------------------------------
  // Rule 4: escaped-underscore identifiers
  // -------------------------------------------------------------------------

  test("rule4: escaped identifier wrapped", function () {
    assertEqual(mdclean.applyRule4("see II\\_API\\_LOG here"),
                "see `II_API_LOG` here");
  });
  test("rule4: single escape", function () {
    assertEqual(mdclean.applyRule4("x\\_y"), "`x_y`");
  });
  test("rule4: bare underscores untouched", function () {
    assertEqual(mdclean.applyRule4("II_API_LOG stays bare"), "II_API_LOG stays bare");
  });
  test("rule4: plain words untouched", function () {
    assertEqual(mdclean.applyRule4("plain text here"), "plain text here");
  });
  test("rule4: mixed escaped and bare", function () {
    assertEqual(mdclean.applyRule4("a\\_b c_d"), "`a_b` c_d");
  });
  test("rule4: maximal token boundary", function () {
    assertEqual(mdclean.applyRule4("set x\\_y to 1"), "set `x_y` to 1");
  });
  test("rule4: token starting with underscore", function () {
    assertEqual(mdclean.applyRule4("\\_priv"), "`_priv`");
  });
  test("rule4: digits in token", function () {
    assertEqual(mdclean.applyRule4("v1\\_2"), "`v1_2`");
  });
  test("rule4: skips code spans", function () {
    assertEqual(mdclean.applyRule4("`II\\_API\\_LOG` in code"), "`II\\_API\\_LOG` in code");
  });
  test("rule4: code span and prose", function () {
    assertEqual(mdclean.applyRule4("`keep\\_me` and fix\\_me"), "`keep\\_me` and `fix_me`");
  });
  test("rule4: escaped underscore after code span", function () {
    assertEqual(mdclean.applyRule4("`code` then a\\_b"), "`code` then `a_b`");
  });
  test("rule4: escaped backslash does not escape", function () {
    assertEqual(mdclean.applyRule4("a\\\\_b"), "a\\\\_b");
  });
  test("rule4: already backticked identifier unchanged", function () {
    assertEqual(mdclean.applyRule4("`II_API_LOG`"), "`II_API_LOG`");
  });
  test("rule4: idempotent", function () {
    var once = mdclean.applyRule4("see II\\_API\\_LOG and `x\\_y`");
    assertEqual(mdclean.applyRule4(once), once);
  });
  test("rule4: double backtick code span", function () {
    assertEqual(mdclean.applyRule4("``a ` b\\_c`` and d\\_e"), "``a ` b\\_c`` and `d_e`");
  });

  // -------------------------------------------------------------------------
  // Lists
  // -------------------------------------------------------------------------

  test("lists: bullet canonical", function () {
    assertEqual(mdclean.clean("- one\n"), "  * one\n");
  });
  test("lists: all bullet markers canonical", function () {
    ["-", "+", "*"].forEach(function (m) {
      assertEqual(mdclean.clean(m + " one\n"), "  * one\n");
    });
  });
  test("lists: numbered canonical", function () {
    assertEqual(mdclean.clean("1. one\n"), " 1. one\n");
  });
  test("lists: paren marker canonical", function () {
    assertEqual(mdclean.clean("1) one\n"), " 1. one\n");
  });
  test("lists: numbering increment default", function () {
    assertEqual(mdclean.clean("1. a\n1. b\n1. c\n"), " 1. a\n 2. b\n 3. c\n");
  });
  test("lists: numbering increment explicit", function () {
    assertEqual(mdclean.clean("1. a\n7. b\n", "increment"), " 1. a\n 2. b\n");
  });
  test("lists: numbering one", function () {
    assertEqual(mdclean.clean("1. a\n1. b\n1. c\n", "one"), " 1. a\n 1. b\n 1. c\n");
  });
  test("lists: numbering resets on non-list block", function () {
    assertEqual(mdclean.clean("1. a\n1. b\n\npara\n\n1. c\n"),
                " 1. a\n 2. b\n\npara\n\n 1. c\n");
  });
  test("lists: blank line does not reset counters", function () {
    assertEqual(mdclean.clean("1. a\n\n1. b\n"), " 1. a\n\n 2. b\n");
  });
  test("lists: continuation line depth 0", function () {
    assertEqual(mdclean.clean("- one\n  continuation\n"), "  * one\n    continuation\n");
  });
  test("lists: continuation line numbered depth 0", function () {
    assertEqual(mdclean.clean("1. one\n   continuation\n"), " 1. one\n    continuation\n");
  });
  test("lists: continuation aligned to content column", function () {
    assertEqual(mdclean.clean("- one\n      deep continuation\n"),
                "  * one\n    deep continuation\n");
  });
  test("lists: empty item has no trailing whitespace", function () {
    assertEqual(mdclean.clean("-\n"), "  *\n");
  });
  test("lists: rewritten line has no trailing whitespace", function () {
    assertEqual(mdclean.clean("- one   \n"), "  * one\n");
  });
  test("lists: thematic break is not a list", function () {
    ["---\n", "* * *\n", "___\n"].forEach(function (src) {
      assertEqual(mdclean.clean(src), src);
    });
  });
  test("lists: nested bullets", function () {
    assertEqual(mdclean.clean("- a\n  - b\n    - c\n"),
                "  * a\n      * b\n          * c\n");
  });
  test("lists: nested numbered", function () {
    assertEqual(mdclean.clean("1. a\n   1. b\n      1. c\n"),
                " 1. a\n     1. b\n         1. c\n");
  });
  test("lists: nested numbering per level", function () {
    assertEqual(mdclean.clean("1. a\n   1. x\n   1. y\n1. b\n"),
                " 1. a\n     1. x\n     2. y\n 2. b\n");
  });
  test("lists: nested numbering one at every depth", function () {
    assertEqual(mdclean.clean("1. a\n   1. x\n   1. y\n1. b\n", "one"),
                " 1. a\n     1. x\n     1. y\n 1. b\n");
  });
  test("lists: two-space nesting reindented to four", function () {
    assertEqual(mdclean.clean("- a\n  - b\n"), "  * a\n      * b\n");
  });
  test("lists: mixed bullet then numbered child", function () {
    assertEqual(mdclean.clean("- a\n  1. b\n"), "  * a\n     1. b\n");
  });
  test("lists: mixed numbered then bullet child", function () {
    assertEqual(mdclean.clean("1. a\n   - b\n"), " 1. a\n      * b\n");
  });
  test("lists: continuation of nested item", function () {
    assertEqual(mdclean.clean("- a\n  - b\n    cont\n"),
                "  * a\n      * b\n        cont\n");
  });
  test("lists: continuation back to outer item", function () {
    assertEqual(mdclean.clean("- a\n  - b\n  outer cont\n"),
                "  * a\n      * b\n    outer cont\n");
  });
  test("lists: deep numbered three digits", function () {
    var src = "";
    for (var n = 1; n <= 100; n++) src += n + ". item\n";
    var out = mdclean.clean(src).split("\n");
    assertEqual(out[0], " 1. item");
    assertEqual(out[98], " 99. item");
    assertEqual(out[99], " 100. item");
  });
  test("lists: child after three-digit parent", function () {
    var src = "";
    for (var n = 1; n <= 99; n++) src += n + ". item\n";
    src += "99. parent\n    - child\n";
    var out = mdclean.clean(src).split("\n");
    assertEqual(out[out.length - 3], " 100. parent");
    assertEqual(out[out.length - 2], "      * child");
  });
  test("lists: blockquote passes through", function () {
    var src = "> - a\n> - b\n";
    assertEqual(mdclean.clean(src), src);
  });
  test("lists: indented table passes through", function () {
    var src = "- a\n  | a | b |\n  |---|---|\n  | 1 | 2 |\n";
    assertEqual(mdclean.clean(src),
                "  * a\n    | a | b |\n    |---|---|\n    | 1 | 2 |\n");
  });

  // -------------------------------------------------------------------------
  // Pipe tables
  // -------------------------------------------------------------------------

  test("tables: basic table", function () {
    assertEqual(mdclean.clean("| a | b |\n|---|---|\n| 1 | 2 |\n"),
                "| a | b |\n| - | - |\n| 1 | 2 |\n");
  });
  test("tables: column width longest plus two", function () {
    assertEqual(mdclean.clean("| name | x |\n|---|---|\n| a | bbbb |\n"),
                "| name | x    |\n| ---- | ---- |\n| a    | bbbb |\n");
  });
  test("tables: all pipes align", function () {
    var out = mdclean.clean("| h1 | header2 |\n|----|---------|\n| a | b |\n").split("\n");
    var positions = out.slice(0, 3).map(function (line) {
      var pos = [];
      for (var i = 0; i < line.length; i++) if (line[i] === "|") pos.push(i);
      return pos.join(",");
    });
    assertEqual(positions[0], positions[1]);
    assertEqual(positions[1], positions[2]);
    assertEqual(positions[0], "0,5,15");
  });
  test("tables: last cell padded", function () {
    var out = mdclean.clean("| a | b |\n|---|---|\n| 1 | 22 |\n").split("\n");
    assertEqual(out[2], "| 1 | 22 |");
    assertEqual(out[0], "| a | b  |");
  });
  test("tables: separator regenerated from width", function () {
    var out = mdclean.clean("| a | b |\n|---|---|\n| 1 | 2 |\n").split("\n");
    assertEqual(out[1], "| - | - |");
  });
  test("tables: alignment markers kept and raise min width", function () {
    var out = mdclean.clean("| a | b | c |\n|:---|:---:|---:|\n| 1 | 2 | 3 |\n").split("\n");
    assertEqual(out[0], "| a  | b   | c  |");
    assertEqual(out[1], "| :- | :-: | -: |");
    assertEqual(out[2], "| 1  | 2   | 3  |");
  });
  test("tables: alignment markers counted in width", function () {
    var out = mdclean.clean("| long header | b | c |\n|:---|---:|---|\n| 1 | 2 | 3 |\n").split("\n");
    assertEqual(out[1], "| :---------- | -: | - |");
  });
  test("tables: escaped pipe is content", function () {
    var out = mdclean.clean("| a\\|b | c |\n|---|---|\n| 1 | 2 |\n").split("\n");
    assertEqual(out[0], "| a\\|b | c |");
    assertEqual(out[1], "| ---- | - |");
    assertEqual(out[2], "| 1    | 2 |");
  });
  test("tables: pipe inside code span is content", function () {
    var out = mdclean.clean("| `a|b` | c |\n|---|---|\n| 1 | 2 |\n").split("\n");
    assertEqual(out[0], "| `a|b` | c |");
    assertEqual(out[1], "| ----- | - |");
  });
  test("tables: ragged row copied verbatim", function () {
    var out = mdclean.clean("| a | b |\n|---|---|\n| 1 |\n| 2 | 3 |\n").split("\n");
    assertEqual(out[0], "| a | b |");
    assertEqual(out[2], "| 1 |");
    assertEqual(out[3], "| 2 | 3 |");
  });
  test("tables: ragged row does not widen columns", function () {
    var out = mdclean.clean("| a | b |\n|---|---|\n| 1 | 2 | 3 |\n| x | y |\n").split("\n");
    assertEqual(out[0], "| a | b |");
    assertEqual(out[2], "| 1 | 2 | 3 |");
    assertEqual(out[3], "| x | y |");
  });
  test("tables: ragged separator row does not break table", function () {
    var out = mdclean.clean("| a | b |\n|---|\n| 1 | 2 |\n").split("\n");
    assertEqual(out[0], "| a | b |");
    assertEqual(out[1], "|---|");
    assertEqual(out[2], "| 1 | 2 |");
  });
  test("tables: trailing spaces after final pipe allowed", function () {
    var out = mdclean.clean("| a | b |  \n|---|---|\n| 1 | 2 |\n").split("\n");
    assertEqual(out[0], "| a | b |");
    assertEqual(out[1], "| - | - |");
    assertEqual(out[2], "| 1 | 2 |");
  });
  test("tables: table without separator row passes through", function () {
    var src = "| a | b |\n| 1 | 2 |\n";
    assertEqual(mdclean.clean(src), src);
  });
  test("tables: single row is not a table", function () {
    var src = "| a | b |\n";
    assertEqual(mdclean.clean(src), src);
  });
  test("tables: separator row only", function () {
    assertEqual(mdclean.clean("| a | b |\n|---|---|\n"), "| a | b |\n| - | - |\n");
  });
  test("tables: table followed by prose", function () {
    assertEqual(mdclean.clean("| a | b |\n|---|---|\n| 1 | 2 |\n\ntext\n"),
                "| a | b |\n| - | - |\n| 1 | 2 |\n\ntext\n");
  });
  test("tables: crlf table", function () {
    assertEqual(mdclean.clean("| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n"),
                "| a | b |\r\n| - | - |\r\n| 1 | 2 |\r\n");
  });
  test("tables: rule4 applied in table cells", function () {
    var out = mdclean.clean("| key | v |\n|---|---|\n| II\\_API\\_LOG | 1 |\n").split("\n");
    assertEqual(out[2], "| `II_API_LOG` | 1 |");
  });

  // -------------------------------------------------------------------------
  // Fenced code blocks
  // -------------------------------------------------------------------------

  test("fences: backtick fence untouched", function () {
    var src = "```\n- not a list\n| a | b |\n```\n";
    assertEqual(mdclean.clean(src), src);
  });
  test("fences: tilde fence untouched", function () {
    var src = "~~~\n- not a list\n~~~\n";
    assertEqual(mdclean.clean(src), src);
  });
  test("fences: four backtick fence untouched", function () {
    var src = "````\n- not a list\n````\n";
    assertEqual(mdclean.clean(src), src);
  });
  test("fences: unclosed fence runs to eof", function () {
    var src = "```\n- not a list\n| a | b |\n";
    assertEqual(mdclean.clean(src), src);
  });
  test("fences: rule4 skipped inside fence", function () {
    var src = "```\nII\\_API\\_LOG\n```\n";
    assertEqual(mdclean.clean(src), src);
  });
  test("fences: fence with info string", function () {
    var src = "```python\n- not a list\n```\n";
    assertEqual(mdclean.clean(src), src);
  });
  test("fences: list after fence resets numbering", function () {
    var out = mdclean.clean("1. a\n1. b\n```\nx\n```\n1. c\n").split("\n");
    assertEqual(out[0], " 1. a");
    assertEqual(out[1], " 2. b");
    assertEqual(out[5], " 1. c");
  });
  test("fences: fence inside item is a continuation", function () {
    var out = mdclean.clean("- a\n  ```\n  - code\n  ```\n- b\n").split("\n");
    assertEqual(out[0], "  * a");
    assertEqual(out[2], "  - code");
    assertEqual(out[4], "  * b");
  });

  // -------------------------------------------------------------------------
  // Line endings, final newline
  // -------------------------------------------------------------------------

  test("endings: lf preserved", function () {
    assertEqual(mdclean.clean("- a\n- b\n"), "  * a\n  * b\n");
  });
  test("endings: crlf preserved", function () {
    assertEqual(mdclean.clean("- a\r\n- b\r\n"), "  * a\r\n  * b\r\n");
  });
  test("endings: final newline absent preserved", function () {
    assertEqual(mdclean.clean("- a"), "  * a");
  });
  test("endings: final newline present preserved", function () {
    assertEqual(mdclean.clean("- a\n"), "  * a\n");
  });
  test("endings: empty input", function () {
    assertEqual(mdclean.clean(""), "");
  });
  test("endings: untouched line keeps trailing whitespace", function () {
    assertEqual(mdclean.clean("text   \n"), "text   \n");
  });
  test("endings: no trailing newline added", function () {
    assertTrue(mdclean.clean("text").slice(-1) !== "\n");
  });

  // -------------------------------------------------------------------------
  // Idempotency
  // -------------------------------------------------------------------------

  var IDEMPOTENCY_CORPUS = [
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
    "| a\\|b | `c|d` |\n|---|---|\n| 1 | 2 |\n"
  ];

  test("idempotency: corpus", function () {
    IDEMPOTENCY_CORPUS.forEach(function (src) {
      ["increment", "one"].forEach(function (numbering) {
        var once = mdclean.clean(src, numbering);
        var twice = mdclean.clean(once, numbering);
        assertEqual(once, twice, "not idempotent (" + numbering + "): " + show(src));
      });
    });
  });
  test("idempotency: crlf corpus", function () {
    IDEMPOTENCY_CORPUS.forEach(function (src) {
      var crlf = src.replace(/\n/g, "\r\n");
      var once = mdclean.clean(crlf);
      assertEqual(once, mdclean.clean(once));
    });
  });

  // -------------------------------------------------------------------------
  // Misc
  // -------------------------------------------------------------------------

  test("misc: rule4 in nested list item", function () {
    assertEqual(mdclean.clean("- a\n  - II\\_API\\_LOG\n"),
                "  * a\n      * `II_API_LOG`\n");
  });
  test("misc: rule4 in continuation line", function () {
    assertEqual(mdclean.clean("- a\n  see II\\_API\\_LOG\n"),
                "  * a\n    see `II_API_LOG`\n");
  });
  test("misc: table at end of file without newline", function () {
    assertEqual(mdclean.clean("| a | b |\n|---|---|\n| 1 | 2 |"),
                "| a | b |\n| - | - |\n| 1 | 2 |");
  });
  test("misc: list without final newline", function () {
    assertEqual(mdclean.clean("- one"), "  * one");
  });
  test("misc: numbering mode must be valid", function () {
    assertThrows(function () { mdclean.clean("- a\n", "bogus"); });
  });
  test("misc: carriage return is not a line break for list matching", function () {
    // Python's "." matches "\r" inside a line; a bullet followed by a "\r" and
    // more text is still one bullet line.
    assertEqual(mdclean.clean("* * *- \r* * *\n"), "  * * *- \r* * *\n");
    assertEqual(mdclean.clean("10. \r\r_\n"), " 1. \r\r_\n");
  });
  test("misc: fence info string may contain a carriage return", function () {
    var src = "```js\r- not a list\n```\n";
    assertEqual(mdclean.clean(src), src);
  });
  test("misc: non-ascii text untouched", function () {
    assertEqual(mdclean.clean("- café\n"), "  * café\n");
    assertEqual(mdclean.clean("日本語\n"), "日本語\n");
  });

  // -------------------------------------------------------------------------
  // Differential check vs mdclean.py (Node only; skipped without Python)
  // -------------------------------------------------------------------------

  var DIFFERENTIAL_INPUTS = [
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
    "| a | b |\n|---|---|\n| 1 |\n| 2 | 3 |\n",
    "| a | b | c |\n|:---|:---:|---:|\n| 1 | 2 | 3 |\n",
    "- a\n  - b\n  outer cont\n",
    "-\n",
    "- one   \n",
    "1) one\n",
    "+ one\n",
    "* one\n",
    "text   \n",
    "- a",
    "| a | b |\n|---|---|\n| 1 | 2 |",
    "````\n- not a list\n````\n",
    "~~~\nII\\_X\n~~~\n",
    "```\nunclosed\n- a\n",
    "a\\\\_b\n",
    "``a ` b\\_c`` and d\\_e\n",
    "1. a\n   1. b\n      1. c\n",
    "- a\n\t- tabbed\n",
    "* * *- \r* * *\n",
    "10. \r\r_\n",
    "```js\r- not a list\n```\n",
    "- café\n",
    "日本語\n"
  ];

  /** Deterministic PRNG (mulberry32) so fuzz inputs are reproducible. */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function fuzzInputs(count, seed) {
    var rnd = mulberry32(seed);
    var pick = function (arr) { return arr[Math.floor(rnd() * arr.length)]; };
    // Fragments assembled into lines: markers, table bits, escapes, odd
    // whitespace, non-ASCII, and stray "\r" (Python's "." matches "\r", JS's
    // does not - a real divergence source).
    var pieces = [
      "- ", "+ ", "* ", "1. ", "1) ", "10. ", "  ", "\t", "   ", "cont",
      "text", "", "|", "||", "---|---", "|:--|--:|", "`", "``", "\\_", "_",
      "II\\_API\\_LOG", "a|b", "\\|", "```", "~~~", "```js", "> ", "---",
      "* * *", "café", "日本語", "  \t ", "x_y", "\u00a0", "\u3000", "\r",
      "😀", "\u000b", "\u2028"
    ];
    var inputs = [];
    for (var i = 0; i < count; i++) {
      var nlines = 1 + Math.floor(rnd() * 8);
      var lines = [];
      for (var j = 0; j < nlines; j++) {
        var k = 1 + Math.floor(rnd() * 4);
        var s = "";
        for (var p = 0; p < k; p++) s += pick(pieces);
        lines.push(s);
      }
      var sep = rnd() < 0.25 ? "\r\n" : "\n";
      var text = lines.join(sep);
      if (rnd() < 0.7) text += sep;
      inputs.push(text);
    }
    return inputs;
  }

  /**
   * Find a working way to run mdclean.py, as {cmd, args} (args = interpreter
   * flags before the script), or null when Python is not usable.
   *
   * Each candidate is verified by actually running the script on a trivial
   * input: on Windows the "py" launcher resolves the script's "python3"
   * shebang and fails for a bare "py mdclean.py", while "py -3.12 mdclean.py"
   * works, so a "--version" probe alone is not enough.
   */
  function findPython() {
    var cp = require("child_process");
    var path = require("path");
    var script = path.join(__dirname, "..", "mdclean.py");
    var candidates = [
      { cmd: "py", args: ["-3.12"] },
      { cmd: "py", args: [] },
      { cmd: "python3", args: [] },
      { cmd: "python", args: [] }
    ];
    for (var i = 0; i < candidates.length; i++) {
      var cand = candidates[i];
      try {
        var out = cp.spawnSync(cand.cmd, cand.args.concat([script]), {
          input: Buffer.from("- one\n", "utf8")
        });
        if (out.status === 0 && out.stdout &&
            out.stdout.toString("utf8") === "  * one\n") {
          return cand;
        }
      } catch (e) {
        // not found, try next
      }
    }
    return null;
  }

  /**
   * Run mdclean.py over a batch of inputs in one Python process.
   *
   * Spawning Python once per input is far too slow on Windows (process
   * startup dominates), so a small driver script imports mdclean and reads a
   * JSON list of {"text", "numbering"} from stdin, writing a JSON list of
   * cleaned texts to stdout.
   */
  function pythonCleanBatch(cp, python, script, inputs) {
    var path = require("path");
    var driver = [
      "import json, sys",
      "sys.path.insert(0, sys.argv[1])",
      "import mdclean",
      // Read/write UTF-8 bytes explicitly: on Windows sys.stdin/stdout default
      // to the locale code page (cp1252), which would mangle non-ASCII text.
      "jobs = json.loads(sys.stdin.buffer.read().decode('utf-8'))",
      "out = [mdclean.clean(j['text'], numbering=j['numbering']) for j in jobs]",
      "sys.stdout.buffer.write(json.dumps(out).encode('utf-8'))"
    ].join("\n");
    var args = python.args.concat(["-c", driver, path.dirname(script)]);
    var res = cp.spawnSync(python.cmd, args, {
      input: Buffer.from(JSON.stringify(inputs), "utf8"),
      maxBuffer: 256 * 1024 * 1024
    });
    if (res.status !== 0) {
      throw new Error("mdclean.py exited " + res.status + ": " +
                      (res.stderr ? res.stderr.toString("utf8") : ""));
    }
    return JSON.parse(res.stdout.toString("utf8"));
  }

  if (isNode) {
    test("differential: ported inputs + seeded fuzz vs mdclean.py", function () {
      var cp = require("child_process");
      var path = require("path");
      var python = findPython();
      if (!python) {
        console.log("  (skipped: no Python found on PATH)");
        return;
      }
      var script = path.join(__dirname, "..", "mdclean.py");
      var inputs = DIFFERENTIAL_INPUTS.concat(fuzzInputs(300, 20261226));
      var jobs = [];
      inputs.forEach(function (text) {
        ["increment", "one"].forEach(function (numbering) {
          jobs.push({ text: text, numbering: numbering });
        });
      });
      var pyOuts = pythonCleanBatch(cp, python, script, jobs);
      assertEqual(pyOuts.length, jobs.length, "batch result count");
      var mismatches = 0;
      jobs.forEach(function (job, i) {
        var jsOut = mdclean.clean(job.text, job.numbering);
        if (jsOut !== pyOuts[i]) {
          mismatches++;
          if (mismatches <= 5) {
            console.log("MISMATCH (" + job.numbering + ") input: " + show(job.text));
            console.log("  py: " + show(pyOuts[i]));
            console.log("  js: " + show(jsOut));
          }
        }
      });
      assertEqual(mismatches, 0, "differential mismatches");
    });
  }

  // -------------------------------------------------------------------------
  // Runner
  // -------------------------------------------------------------------------

  function run() {
    var passed = 0;
    tests.forEach(function (t) {
      try {
        t.fn();
        passed++;
      } catch (e) {
        failures.push({ name: t.name, error: e });
        console.log("FAIL: " + t.name + "\n  " + (e && e.message ? e.message : e));
      }
    });
    console.log(passed + " passed, " + failures.length + " failed, " +
                tests.length + " total");
    return failures.length === 0;
  }

  global.mdcleanTests = { tests: tests, run: run, assertEqual: assertEqual };

  if (isNode) {
    var ok = run();
    process.exitCode = ok ? 0 : 1;
  }
}(typeof globalThis !== "undefined" ? globalThis : this));
