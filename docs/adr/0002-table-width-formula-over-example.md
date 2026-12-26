# Table column width comes from the formula, not the worked example

Rule 3b (column width = longest cell text + 1 space each side) and the worked
example in the same rule set disagree: the example's columns are 10/8/9 wide,
the formula gives 9/6/9. The formula wins. It is reproducible from content
alone, so the same table formats identically in every file; keeping the
example's wider padding would make output depend on the input's existing
padding and produce noisy re-pad diffs. The example is treated as
hand-eyeballed and will be re-padded by the tool.

## Consequences

- Alignment markers (`:---:` etc.) are kept and counted toward the column
  width, so an aligned column can be 1-2 characters wider than the formula
  alone gives.
- Every cell, including the last, is padded to the column width so all `|`
  align.
