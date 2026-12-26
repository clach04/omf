# Rule 4 fires only on tokens that already contain an escaped underscore

Rule 4 wraps identifiers in backticks instead of backslash-escaping their
underscores. It fires only on a maximal token (letters, digits, underscores)
that contains at least one `\_`: the escapes are removed and the token is
wrapped, so `II\_API\_LOG` becomes `II_API_LOG`. Tokens whose underscores are
already bare are left untouched, so an unescaped `II_API_LOG` in prose stays
bare. The wider options (any underscore-bearing token; paths and URLs) were
rejected because they backtick ordinary prose (`file_name` in a sentence) and
break links when a backtick lands inside a URL.

## Consequences

- A document that never escaped its underscores gets no rule-4 benefit; the
  escape is the signal that the author meant an identifier.
- The maximal token boundary is crude: `set x\_y to 1` becomes
  ``set `x_y` to 1``.
- Applied on every non-fenced line, skipping code spans.
- Marked for future review: issue hash:33512606 (review rule 4 underscore
  backticking scope).
