<!--
DRAFT ONLY. Not sent to anyone. Dan picks the print shop and approves the send.
Written 2026-12-22 from the press PDF builder (src/lib/magazine/magazinePdfBuilder.mjs).
-->

# Smarter.Poker Magazine: Printer Proof Pack

## How To Get The Proof File

- **Press PDF:** `https://smarter.poker/api/news/magazine-pdf?issue=<YYYY-MM>&press=1`
- **Preflight Only:** add `&preflight=1` for a page-by-page report (photo sharpness, rights, fonts) instead of the file.
- The `X-Press-Preflight` header on every press file says whether fonts are embedded and how many pages swapped a photo for house art.

## Spec Sheet

| Item | Value |
|---|---|
| Pages | 48, self cover, saddle stitched (pages come in multiples of 4) |
| Trim | 8.375 x 10.875 in |
| Bleed | 0.125 in on every side |
| Crop Marks | On every sheet, outside the bleed, with a page slug line |
| Page Boxes | TrimBox and BleedBox set on every page |
| Color | All type, rules and panels are CMYK vector |
| Photos | Only photos we own or license and that reach 300 dpi at their printed size are placed; any other photo slot prints our own vector art. A placed photo is RGB, so the shop converts it |
| Fonts | All embedded (Liberation Sans, Serif and Mono, SIL Open Font License) |
| QR Codes | Vector, at least 0.6 in square |
| File | One PDF, one page per sheet, in reading order |

## Choices For Dan Before Sending

- **Print Shop And Recipient:** {Dan To Choose}
- **Quantity:** {Dan To Set}
- **Paper:** {Dan To Set, For Example 80 lb Gloss Text Throughout}
- **Delivery Address And Date:** {Dan To Set}

## Draft Email To The Print Shop

Subject: Print Quote And Proof Request: Smarter.Poker Magazine, 48 Pages

Hi {Shop Contact},

I'd like a quote and a hard proof for our monthly magazine, Smarter.Poker Magazine. It's 48 pages, self cover, saddle stitched, trimmed at 8.375 x 10.875 inches with 0.125 inch bleed. The attached press PDF has crop marks, trim and bleed boxes, embedded fonts and CMYK vector color; any photos in it are RGB, so please convert them to your press profile.

For this run I'm looking at {Quantity} copies on {Paper}, delivered to {Address} by {Date}. Could you send a price, a turnaround time and a proof before the run? Please also tell me if your preflight flags anything in the file.

Thanks,

Dan
Smarter.Poker
PO Box 1905, 9624 Cicero Ave, Oak Lawn, IL 60453
