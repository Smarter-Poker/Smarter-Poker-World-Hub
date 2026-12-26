# An Email Is Matched Exactly (2026-12-26)

An underscore in an email address is a wildcard to a case-insensitive database
search. `ensure-profile` was fixed for this on 2026-08-04 and the newsletter later.
Other lookups, one of them merged this morning (#4820), were not, and none of
the fixes covered every wildcard.

- **Who was affected:** nobody. No account, member or subscriber holds an address
  with `%` or `*`, and no address with an underscore matches a second person.
- **Why it kept coming back:** each fix was a line in one file. There was no shared
  function to use and no check that failed without it.
- **Now:** one function, `exactEmailPattern`, used by all 18 lookups, and a law that
  fails on any lookup by email that does not use it.
