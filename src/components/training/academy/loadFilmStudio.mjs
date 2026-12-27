// A compile-time branch keeps WebGL out of server-side rendering.
// The browser loads these modules only on fallback or reduced motion.
export const loadFilmStudio = typeof window === 'undefined' ? null : async () => {
  const [{ studio }, { filmPlan }] = await Promise.all([
    import('./filmStudio.mjs'),
    import('./filmPlan.mjs'),
  ]);
  return { studio, filmPlan };
};
