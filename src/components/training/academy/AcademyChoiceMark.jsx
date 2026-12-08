// A radio-style marker for Poker Academy answer buttons. The chosen answer is
// shown by shape (the ring fills), not by border colour alone, so a learner who
// cannot see the colour change still sees which answer is theirs. Screen
// readers get the same state from the button's aria-pressed.

export const ACADEMY_VISUALLY_HIDDEN = Object.freeze({
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
});

export default function AcademyChoiceMark({ selected = false }) {
  return (
    <span
      aria-hidden="true"
      data-choice-mark={selected ? 'selected' : 'open'}
      style={{
        flex: 'none',
        display: 'inline-block',
        width: 16,
        height: 16,
        boxSizing: 'border-box',
        borderRadius: '50%',
        border: '2px solid currentColor',
        background: selected ? 'radial-gradient(circle, currentColor 0 38%, transparent 42%)' : 'transparent',
      }}
    />
  );
}
