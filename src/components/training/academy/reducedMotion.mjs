// Scrolling and motion in the Poker Academy respect the learner's operating
// system "reduce motion" setting. A smooth scroll is motion, so a learner who
// asked for less of it gets an instant jump instead.

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** 'auto' when the learner asked for reduced motion, otherwise 'smooth'. */
export function academyScrollBehavior() {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}
