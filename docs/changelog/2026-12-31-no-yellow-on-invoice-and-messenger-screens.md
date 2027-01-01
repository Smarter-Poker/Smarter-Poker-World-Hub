# No yellow on the invoice and Messenger screens

Owner, 2026-12-31: "change all yellow font to another color".

Why it broke: the waiting colour (`INVOICE_TONES.warning`, the dock pill) was an
amber typed by hand, against `docs/SMARTERDESIGN.md`, and no test read a colour
on these screens. Now overdue and problems are red, waiting is blue. Law:
`__tests__/invoice-and-messenger-screens-carry-no-yellow.law.test.mjs`.
