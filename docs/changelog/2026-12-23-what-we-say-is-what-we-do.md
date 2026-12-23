# What we say is what we do (2026-12-23)

- **One page per search.** Nine pairs of pages answered the same search. The stronger page stays, keeps the other's sourced content, and the old address redirects once. An unsourced comparison (GTO Nexus) is retired. List: `src/lib/seo/mergedPages.js`.
- **One record per product.** What is free and what needs VIP or a day pass lives in `src/content/product`, tied to the real gates and billing constants. Pages, plain-text twins, llms files, the MCP server and emails read it.
- **Competitor facts carry a source and a date.** `src/content/compare/competitors`. Claims without a source are gone. An old record is named by its test; it never blocks a release.
- **Solver accuracy** is stated as the 1% limit the training contract enforces, not 0.05%.
- **One signup offer at a time**, worded for the page, never over checkout.
- **PLO5 and PLO6 embeds** open on that game and really load on other sites. A shared result reopens the same result.
- **New:** PLO5 and PLO6 starting-hand equity tables with a reproducible script and CSV; Spanish odds calculator and dealer toke pages.
- **City and state pages** show the games, stakes and hours on file, and nothing we do not have. Cities with nothing on file are out of search.

Root causes were the same three: facts typed by hand on many pages, no link between a claim and the code that decides it, and surfaces that each decided alone. Each fix has a law test that fails on the old code.

## Follow-up

The PLO5 and PLO6 data page and the Spanish pages used calculator classes without loading the calculator styles, so their tables ran together. They load them now. Guard: `tool-styles-travel-with-the-page.law`. An unsupported "90% of practical GTO value" line is gone.
