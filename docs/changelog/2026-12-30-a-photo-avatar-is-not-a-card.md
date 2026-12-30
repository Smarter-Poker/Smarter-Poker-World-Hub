# A photo avatar is not a card

Both photo avatars made in the live check came back as a framed playing card:
clear outside the card, a gold pattern or black inside it. The request said
"poker portrait" and the check looked only outside the figure.

The first fix asked for the figure "cut out" with the background "erased". Four
more live pictures: two clean, one with a sticker outline, one with blocks of the
room still behind the player.

- The photo request now asks for a new studio picture on a white wall. It names
  no card, paper, cutting or erasing.
- `cutout` refuses a picture whose outline is mostly long level or upright lines.
  Cards and room pieces measured 0.55 to 0.77; 51 good portraits 0.27 at most
  (limit 0.4). It replaces the card rule and catches the cards too.

Tests: `__tests__/custom-avatar-generation.test.mjs`.
