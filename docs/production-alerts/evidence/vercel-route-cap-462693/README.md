# Vercel route cap (alert 462693)

`dpl_CKRWqXEoz3jcR1Jr3AqrhbodS9jn`, commit `6d845f786`, 2026-12-22: the build
completed, then the deploy was refused with `too_many_routes`: "Max is 2048,
received 2049".

## Where the routes were

Countable parts at each commit. `dynamicPages` and `dataPages` are counted twice.

| commit | vercel.json | headers | redirects | rewrites | dynamicPages | dataPages | sum | result |
|---|---|---|---|---|---|---|---|---|
| `43c5e05fd` | 239 | 57 | 260 | 600 | 326 | 454 | 1936 | deployed |
| `d72b0260` | 239 | 57 | 260 | 606 | 326 | 468 | 1956 | deployed |
| `6d845f786` | 239 | 57 | 260 | 606 | 328 | 468 | 1958 | refused at 2049 |
| this branch | 239 | 57 | 260 | 426 | 328 | 468 | 1778 | not deployed yet |

2049 - 1958 = 91 routes come from the builder and the middleware matchers. The
builder's exact total was not read: counting data pages twice is an estimate
that fits the refused build and the two that deployed.

## Same routing before and after

`compare-routing.cjs` runs old and new `beforeFiles` through Next's own matcher
and through `@vercel/routing-utils`, for every path, with a trailing slash, an
extra segment and an extra letter, each under four header and query mixes:

```
next   { cases: 2288, rewritten: 776, different: 0 }
vercel { cases: 2288, rewritten: 776, different: 0 }
```

Vercel's result is compared after decoding the query: the compiled rule leaves
`/` unescaped inside `path=`, which decodes to the same value.
