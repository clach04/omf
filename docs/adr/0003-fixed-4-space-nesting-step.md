# Fixed 4-column nesting step for list items

Each nesting level moves a child item's marker exactly 4 columns right of its
parent's marker: bullets at 2, 6, 10...; numbered items at 1, 5, 9.... The
first proposal (child marker at the parent's content column) was rejected
during design: it put a child bullet's `* ` at column 4, the same column as
the parent's continuation text, so a continuation line starting with `*` or
`-` was ambiguous with a child item. A 2-space step has the same collision one
level down. Continuation lines indent to their own item's content column, so
continuation always aligns with its text.

## Consequences

- Deep lists push text right (level 3 numbered starts at column 13).
- 4 spaces is more than CommonMark's minimum, so hand-written input using
  2-space nesting is re-indented to the 4-column step.
- Nested items are renumbered per level; `--numbering one` applies at every
  depth.
- Indented tables and blockquotes still pass through untouched; only list
  children are recognised inside an open item.
