# Tapping A Map Opens It Full Screen

Dan: "when a map is clicked, it should open to full screen, not stay tiny". Checked
on a real iPhone near Chicago.

- Tapping any Poker Near Me map fills the screen: Map, Poker Rooms, room pages, the
  trip planner and search. Tapping a room also opens its card. The map where a tap
  places a pin is the one exception.
- Full screen shows every room in the area. The small map showed 8 of 10. Closing it
  returns the small map to the search area.
- A finger on the small map scrolls the page. Before, the map kept every touch, so
  the page could not be scrolled from there.
- The small map lost the key, counts and app chooser, which covered a third of it.
- Close up, the black shape around the country is hidden. Its rough coastline cut
  through Lake Michigan and through "Chicago" and "Evanston".
- The counts read "10 Of 10 On This Map" instead of "In Frame", "Mapped" and "Z9".
- A long city no longer pushes the distance under a card's close button.

**Why it was like this.** The map was built for a mouse, with a small full screen
button, and `touch-action: none` was added so it could be dragged by touch.
Guard: `__tests__/pnm-tapped-map-opens-full-screen.law.test.mjs`.
