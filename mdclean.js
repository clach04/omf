/* mdclean.js - browser/Node port of mdclean.py (line-based Markdown cleaner).
 *
 * Hand port of the Python cleaner; rules must match mdclean.py exactly.
 * See CONTEXT.md, docs/adr/0001..0006 and tests/test_mdclean.js.
 *
 * Only three constructs are rewritten:
 *   - list items (bullets -> "  * ", numbered -> " 1. ") plus continuation lines;
 *   - pipe tables (re-padded so every "|" lines up);
 *   - escaped-underscore identifiers (II\_API\_LOG -> `II_API_LOG`).
 * Every other line is copied byte-for-byte. Fenced code blocks are untouched.
 *
 * UMD-style: works as a plain <script> (defines globalThis.mdclean) and as a
 * CommonJS module (require("./mdclean.js")) for the Node test suite.
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module && module.exports) {
    module.exports = factory();
  } else {
    root.mdclean = factory();
  }
}(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // -------------------------------------------------------------------------
  // Whitespace helpers (close to Python str.strip/rstrip semantics)
  // -------------------------------------------------------------------------

  var PY_WS = "[ \\t\\n\\r\\f\\v\\u0085\\u00a0\\u1680\\u2000-\\u200a" +
              "\\u2028\\u2029\\u202f\\u205f\\u3000]";
  var PY_STRIP_RE = new RegExp("^" + PY_WS + "+|" + PY_WS + "+$", "g");
  var PY_RSTRIP_RE = new RegExp(PY_WS + "+$");

  function strip(s) {
    return s.replace(PY_STRIP_RE, "");
  }

  function rstrip(s) {
    return s.replace(PY_RSTRIP_RE, "");
  }

  function rstripSpTab(s) {
    return s.replace(/[ \t]+$/, "");
  }

  /** Number of code points in *s* (Python len() of a str). */
  function cpLen(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
        var d = s.charCodeAt(i + 1);
        if (d >= 0xDC00 && d <= 0xDFFF) {
          i++;
        }
      }
      n++;
    }
    return n;
  }

  function padRight(text, width) {
    var pad = width - cpLen(text);
    return pad > 0 ? text + " ".repeat(pad) : text;
  }

  // -------------------------------------------------------------------------
  // Line splitting / joining
  // -------------------------------------------------------------------------

  /** Split *text* into [content, ending] pairs, keeping line endings. */
  function splitLines(text) {
    var lines = [];
    var i = 0;
    var n = text.length;
    while (i < n) {
      var j = text.indexOf("\n", i);
      if (j === -1) {
        lines.push([text.slice(i), ""]);
        break;
      }
      if (j > i && text[j - 1] === "\r") {
        lines.push([text.slice(i, j - 1), "\r\n"]);
      } else {
        lines.push([text.slice(i, j), "\n"]);
      }
      i = j + 1;
    }
    return lines;
  }

  /** Return the dominant line ending of *lines* (CRLF or LF). */
  function dominantEol(lines) {
    var crlf = 0;
    var lf = 0;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i][1] === "\r\n") crlf++;
      else if (lines[i][1] === "\n") lf++;
    }
    return crlf > lf ? "\r\n" : "\n";
  }

  /** Ending used by a rewritten line: the dominant EOL, or nothing. */
  function endingFor(ending, eol) {
    return ending ? eol : "";
  }

  // -------------------------------------------------------------------------
  // Fenced code blocks
  // -------------------------------------------------------------------------

  // Python's "." matches every char except "\n" (so it does match "\r"); the
  // JS "." excludes "\r" as well, so use [^\n]* here for exact parity.
  var FENCE_OPEN_RE = /^[ \t]*(`{3,}|~{3,})([^\n]*)$/;

  /** Return [char, length] if *content* opens a fence, else null. */
  function openingFence(content) {
    var m = FENCE_OPEN_RE.exec(content);
    if (!m) return null;
    var marker = m[1];
    var info = m[2];
    // An info string for a backtick fence may not contain a backtick
    // (otherwise a line like ```code``` would look like a fence).
    if (marker[0] === "`" && info.indexOf("`") !== -1) return null;
    return [marker[0], marker.length];
  }

  /** True if *content* closes a fence of *char* that is at least *length*. */
  function closingFence(content, ch, length) {
    var s = strip(content);
    if (s.length < length) return false;
    for (var i = 0; i < s.length; i++) {
      if (s[i] !== ch) return false;
    }
    return true;
  }

  /** List of booleans: true for every line inside a fence. */
  function fencedFlags(contents) {
    var flags = [];
    var fence = null;
    for (var i = 0; i < contents.length; i++) {
      var content = contents[i];
      if (fence === null) {
        var opened = openingFence(content);
        if (opened !== null) {
          fence = opened;
          flags.push(true);
        } else {
          flags.push(false);
        }
      } else {
        flags.push(true);
        if (closingFence(content, fence[0], fence[1])) {
          fence = null;
        }
      }
    }
    return flags;
  }

  // -------------------------------------------------------------------------
  // Rule 4: escaped-underscore identifiers
  // -------------------------------------------------------------------------

  function isTokenChar(ch) {
    var c = ch.charCodeAt(0);
    return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) ||
           (c >= 97 && c <= 122) || c === 95;
  }

  /** Return [[start, end], ...] ranges of inline code spans (backticks incl.). */
  function codeSpans(s) {
    var spans = [];
    var i = 0;
    var n = s.length;
    while (i < n) {
      if (s[i] !== "`") {
        i++;
        continue;
      }
      var j = i;
      while (j < n && s[j] === "`") j++;
      var run = j - i;
      var k = j;
      var close = -1;
      while (k < n) {
        if (s[k] === "`") {
          var m = k;
          while (m < n && s[m] === "`") m++;
          if (m - k === run) {
            close = m;
            break;
          }
          k = m;
        } else {
          k++;
        }
      }
      if (close === -1) {
        // Unclosed run: the backticks are literal text.
        i = j;
      } else {
        spans.push([i, close]);
        i = close;
      }
    }
    return spans;
  }

  /** Apply rule 4 to a stretch of text that contains no code spans. */
  function rule4Segment(seg) {
    var out = [];
    var i = 0;
    var n = seg.length;
    while (i < n) {
      var c = seg[i];
      if (isTokenChar(c) || (c === "\\" && i + 1 < n && seg[i + 1] === "_")) {
        var j = i;
        var buf = [];
        var escaped = false;
        while (j < n) {
          var cj = seg[j];
          if (isTokenChar(cj)) {
            buf.push(cj);
            j++;
          } else if (cj === "\\" && j + 1 < n && seg[j + 1] === "_") {
            buf.push("_");
            escaped = true;
            j += 2;
          } else {
            break;
          }
        }
        if (escaped) {
          out.push("`" + buf.join("") + "`");
        } else {
          out.push(seg.slice(i, j));
        }
        i = j;
      } else if (c === "\\" && i + 1 < n && seg[i + 1] === "\\") {
        // An escaped backslash is literal text, so the backslash that
        // follows it cannot start a "\_" escape.
        out.push("\\\\");
        i += 2;
      } else {
        out.push(c);
        i++;
      }
    }
    return out.join("");
  }

  /** Wrap escaped-underscore tokens in backticks, skipping code spans. */
  function applyRule4(s) {
    var spans = codeSpans(s);
    if (!spans.length) return rule4Segment(s);
    var out = [];
    var pos = 0;
    for (var k = 0; k < spans.length; k++) {
      var start = spans[k][0];
      var end = spans[k][1];
      out.push(rule4Segment(s.slice(pos, start)));
      out.push(s.slice(start, end));
      pos = end;
    }
    out.push(rule4Segment(s.slice(pos)));
    return out.join("");
  }

  // -------------------------------------------------------------------------
  // Pipe tables
  // -------------------------------------------------------------------------

  /** True if *content* starts at column 0 and ends with "|". */
  function isTableRow(content) {
    var s = rstripSpTab(content);
    return s.length >= 2 && s[0] === "|" && s[s.length - 1] === "|";
  }

  /** Split a table row into raw cell texts. */
  function splitCells(content) {
    var s = rstripSpTab(content);
    var inner = s.slice(1, -1);
    var cells = [];
    var buf = [];
    var i = 0;
    var n = inner.length;
    while (i < n) {
      var c = inner[i];
      if (c === "\\" && i + 1 < n && inner[i + 1] === "|") {
        buf.push("\\|");
        i += 2;
        continue;
      }
      if (c === "`") {
        var j = i;
        while (j < n && inner[j] === "`") j++;
        var run = j - i;
        var k = j;
        var close = -1;
        while (k < n) {
          if (inner[k] === "`") {
            var m = k;
            while (m < n && inner[m] === "`") m++;
            if (m - k === run) {
              close = m;
              break;
            }
            k = m;
          } else {
            k++;
          }
        }
        if (close === -1) {
          buf.push(inner.slice(i, j));
          i = j;
        } else {
          buf.push(inner.slice(i, close));
          i = close;
        }
        continue;
      }
      if (c === "|") {
        cells.push(buf.join(""));
        buf = [];
        i++;
        continue;
      }
      buf.push(c);
      i++;
    }
    cells.push(buf.join(""));
    return cells;
  }

  var SEP_CELL_RE = /^:?-+:?$/;

  /** True if *content* is a table separator row (dashes with optional ":"). */
  function isSeparatorRow(content) {
    if (!isTableRow(content)) return false;
    var cells = splitCells(content);
    if (!cells.length) return false;
    for (var i = 0; i < cells.length; i++) {
      if (!SEP_CELL_RE.test(strip(cells[i]))) return false;
    }
    return true;
  }

  /** Return the alignment of a separator cell: left/right/center/null. */
  function alignment(cell) {
    var text = strip(cell);
    var left = text.charAt(0) === ":";
    var right = text.length > 0 && text.charAt(text.length - 1) === ":";
    if (left && right) return "center";
    if (left) return "left";
    if (right) return "right";
    return null;
  }

  /** Content width a separator cell needs: one dash plus its ":" markers. */
  function minContentWidth(align) {
    if (align === "center") return 3;
    if (align === "left" || align === "right") return 2;
    return 1;
  }

  /** Dashes filling *width*, keeping the alignment markers. */
  function renderSeparatorCell(align, width) {
    if (align === "center") return ":" + "-".repeat(width - 2) + ":";
    if (align === "left") return ":" + "-".repeat(width - 1);
    if (align === "right") return "-".repeat(width - 1) + ":";
    return "-".repeat(width);
  }

  /**
   * Format a run of table rows.
   *
   * *rowContents* are the rule-4-applied row texts, *rowRaw* the original
   * [content, ending] pairs. Returns the output [content, ending] pairs.
   */
  function formatTable(rowContents, rowRaw, eol) {
    var parsed = [];
    for (var i = 0; i < rowContents.length; i++) {
      parsed.push(splitCells(rowContents[i]));
    }
    var ncols = parsed[0].length;

    // Row 1 is the separator row; if it is ragged there is no alignment info.
    var sepAlignments = null;
    if (parsed[1].length === ncols) {
      sepAlignments = [];
      for (var a = 0; a < ncols; a++) {
        sepAlignments.push(alignment(parsed[1][a]));
      }
    }

    var widths = [];
    for (var w = 0; w < ncols; w++) widths.push(1);
    for (var idx = 0; idx < parsed.length; idx++) {
      if (idx === 1 || parsed[idx].length !== ncols) continue;
      for (var j = 0; j < ncols; j++) {
        var text = strip(parsed[idx][j]);
        if (cpLen(text) > widths[j]) widths[j] = cpLen(text);
      }
    }
    if (sepAlignments !== null) {
      for (var c = 0; c < ncols; c++) {
        var minW = minContentWidth(sepAlignments[c]);
        if (minW > widths[c]) widths[c] = minW;
      }
    }

    var out = [];
    for (var r = 0; r < parsed.length; r++) {
      var cells = parsed[r];
      var r4Text = rowContents[r];
      var origContent = rowRaw[r][0];
      var ending = rowRaw[r][1];
      if (r === 1 && sepAlignments !== null) {
        var sepParts = [];
        for (var p = 0; p < ncols; p++) {
          sepParts.push(" " + renderSeparatorCell(sepAlignments[p], widths[p]) + " ");
        }
        out.push(["|" + sepParts.join("|") + "|", endingFor(ending, eol)]);
        continue;
      }
      if (cells.length !== ncols) {
        // Ragged row: copied verbatim (rule 4 may still have rewritten it).
        if (r4Text === origContent) {
          out.push([origContent, ending]);
        } else {
          out.push([rstrip(r4Text), endingFor(ending, eol)]);
        }
        continue;
      }
      var parts = [];
      for (var q = 0; q < ncols; q++) {
        parts.push(" " + padRight(strip(cells[q]), widths[q]) + " ");
      }
      out.push(["|" + parts.join("|") + "|", endingFor(ending, eol)]);
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Lists
  // -------------------------------------------------------------------------

  var BULLET_RE = /^([ \t]*)([-+*])(?:([ \t]+)([^\n]*))?$/;
  var NUMBER_RE = /^([ \t]*)((?:\p{Nd})+[.)])(?:([ \t]+)([^\n]*))?$/u;
  var THEMATIC_BREAK_RE = /^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

  var NESTING_STEP = 4;
  var BULLET_COL = 2;
  var NUMBER_COL = 1;

  /** Column at the end of *s*, expanding tabs to 4-column stops. */
  function col(s) {
    var c = 0;
    for (var i = 0; i < s.length; i++) {
      c = s[i] === "\t" ? c + (4 - c % 4) : c + 1;
    }
    return c;
  }

  /** Return the leading whitespace of *s*. */
  function leadingWs(s) {
    var m = /^[ \t]*/.exec(s);
    return m ? m[0] : "";
  }

  /** Return {kind, markerCol, contentCol, rest} or null. */
  function matchListMarker(content) {
    if (strip(content) === "") return null;
    if (THEMATIC_BREAK_RE.test(content)) {
      // "---", "* * *": a thematic break, not a list item.
      return null;
    }
    var m = BULLET_RE.exec(content);
    var kind;
    if (m) {
      kind = "bullet";
    } else {
      m = NUMBER_RE.exec(content);
      if (!m) return null;
      kind = "numbered";
    }
    var indent = m[1];
    var marker = m[2];
    var spaces = m[3] || "";
    var rest = m[4] || "";
    var markerCol = col(indent);
    var contentCol;
    if (spaces) {
      contentCol = col(indent + marker + spaces);
    } else {
      contentCol = markerCol + cpLen(marker) + 1;
    }
    return { kind: kind, markerCol: markerCol, contentCol: contentCol, rest: rest };
  }

  // -------------------------------------------------------------------------
  // The cleaner
  // -------------------------------------------------------------------------

  /**
   * Return the cleaned form of *text*.
   *
   * *numbering* is "increment" (1., 2., 3. ...) or "one" (1. everywhere).
   */
  function clean(text, numbering) {
    if (numbering === undefined || numbering === null) numbering = "increment";
    if (numbering !== "increment" && numbering !== "one") {
      throw new Error("numbering must be 'increment' or 'one'");
    }

    var rawLines = splitLines(text);
    var eol = dominantEol(rawLines);
    var contents = [];
    var i;
    for (i = 0; i < rawLines.length; i++) contents.push(rawLines[i][0]);
    var fenced = fencedFlags(contents);
    // Rule 4 is applied to every non-fenced line up front; the structural
    // passes below work on the rule-4-applied text.
    var r4 = [];
    for (i = 0; i < contents.length; i++) {
      r4.push(fenced[i] ? contents[i] : applyRule4(contents[i]));
    }

    var out = [];
    var stack = [];      // open list items, deepest last
    var counters = [];   // per-level numbering counters

    /** Emit line *idx* untouched, or as a rule-4-rewritten line. */
    function emitRule4(idx) {
      if (r4[idx] === contents[idx]) {
        out.push([contents[idx], rawLines[idx][1]]);
      } else {
        out.push([rstrip(r4[idx]), endingFor(rawLines[idx][1], eol)]);
      }
    }

    /** Index in *stack* of the item a line at *indentCol* belongs to. */
    function ownerOf(indentCol) {
      for (var d = stack.length - 1; d >= 0; d--) {
        if (indentCol >= stack[d].inContent) return d;
      }
      return null;
    }

    var n = rawLines.length;
    i = 0;
    while (i < n) {
      if (fenced[i]) {
        // A fence is a new non-list block unless it is indented inside an
        // open item, in which case it belongs to that item.
        if (ownerOf(col(leadingWs(contents[i]))) === null) {
          stack.length = 0;
          counters.length = 0;
        }
        out.push([contents[i], rawLines[i][1]]);
        i++;
        continue;
      }

      var content = r4[i];

      // --- pipe tables (column 0 only) ---
      if (isTableRow(content) && i + 1 < n && !fenced[i + 1] &&
          isSeparatorRow(r4[i + 1])) {
        var j = i;
        while (j < n && !fenced[j] && isTableRow(r4[j])) j++;
        var formatted = formatTable(r4.slice(i, j), rawLines.slice(i, j), eol);
        for (var f = 0; f < formatted.length; f++) out.push(formatted[f]);
        stack.length = 0;
        counters.length = 0;
        i = j;
        continue;
      }

      // --- list item marker ---
      var marker = matchListMarker(content);
      if (marker !== null) {
        var kind = marker.kind;
        var markerColIn = marker.markerCol;
        var contentColIn = marker.contentCol;
        var rest = marker.rest;
        // Depth relative to the previous item's content column: an item
        // whose marker is at/past it is a child, otherwise the stack is
        // popped until an ancestor (or no item at all) remains.
        while (stack.length && stack[stack.length - 1].threshold > markerColIn) {
          stack.pop();
        }
        var depth = stack.length ? stack[stack.length - 1].depth + 1 : 0;
        var markerColOut = (kind === "bullet" ? BULLET_COL : NUMBER_COL) +
                           NESTING_STEP * depth;
        var markerOut;
        if (kind === "bullet") {
          markerOut = "* ";
        } else {
          var num;
          if (numbering === "one") {
            num = 1;
          } else {
            while (counters.length <= depth) counters.push(0);
            counters[depth] += 1;
            num = counters[depth];
            counters.length = depth + 1;
          }
          markerOut = num + ". ";
        }
        var outContentCol = markerColOut + cpLen(markerOut);
        rest = rstrip(rest);
        var lineOut;
        if (rest) {
          lineOut = " ".repeat(markerColOut) + markerOut + rest;
        } else {
          lineOut = rstrip(" ".repeat(markerColOut) + markerOut);
        }
        out.push([lineOut, endingFor(rawLines[i][1], eol)]);
        // A child marker sits NESTING_STEP columns right of its parent's
        // marker. A numbered item with a 3+ digit number has a content
        // column past that step, so the child threshold is capped at the
        // step; otherwise the next run would not see its own children.
        stack.push({
          depth: depth,
          inMarker: markerColIn,
          inContent: contentColIn,
          outContent: outContentCol,
          threshold: Math.min(contentColIn, markerColIn + NESTING_STEP)
        });
        i++;
        continue;
      }

      // --- blank line: untouched, and it does not reset the list ---
      if (strip(content) === "") {
        out.push([contents[i], rawLines[i][1]]);
        i++;
        continue;
      }

      // --- continuation line of the previous item ---
      // A non-marker line indented to or past an item's content column
      // belongs to the deepest such item; anything shallower closes it.
      var owner = ownerOf(col(leadingWs(content)));
      if (owner !== null) {
        stack.length = owner + 1;
        var body = strip(content);
        lineOut = " ".repeat(stack[owner].outContent) + body;
        out.push([lineOut, endingFor(rawLines[i][1], eol)]);
        i++;
        continue;
      }

      // --- anything else: a new non-list block, pass through ---
      stack.length = 0;
      counters.length = 0;
      emitRule4(i);
      i++;
    }

    var result = "";
    for (i = 0; i < out.length; i++) result += out[i][0] + out[i][1];
    return result;
  }

  return {
    clean: clean,
    applyRule4: applyRule4
  };
}));
