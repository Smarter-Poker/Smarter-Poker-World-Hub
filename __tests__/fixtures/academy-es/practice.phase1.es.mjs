// Test fixture in the shape of src/content/academy/es/practice.phase1.es.mjs.
export const PRACTICE_ES_PHASE_1 = Object.freeze({
  'meet-the-cards': {
    title: 'Lee Una Carta Y Encuentra Un Par',
    rounds: [
      {
        prompt: '¿Qué te dice la A en esta carta?',
        options: ['Su valor', 'Su palo', 'Su valor en fichas'],
        hint: 'Mira la letra y la forma por separado.',
        feedback: 'A es el valor. La forma de pica es el palo.',
        answer: 2, // never read
        cards: [{ rank: 'K', suit: 'h' }], // never read
      },
    ],
  },
});
