// Test fixture in the shape of src/content/academy/es/lessons.phase1.es.mjs.
// Deliberately partial: some strings are missing or blank so the fallback to
// English is exercised, and one key the English lesson lacks is ignored.
export const LESSONS_ES_PHASE_1 = Object.freeze({
  'spot-a-pair': {
    headline: 'Reconoce Un Par',
    summary: '', // blank: falls back to English
    sections: [
      {
        heading: 'Las Cuatro Manos Más Comunes',
        paragraphs: [
          'En la lección 1 viste que las manos suben por una escala, con un par un escalón por encima de no tener par. El Curso 1.2 enseña cada escalón de esa escala para que puedas juzgar cualquier showdown. Empieza con las cuatro manos que formarás más a menudo.',
          'Toda mano de póker tiene exactamente cinco cartas. Cuando tu mano es un par, las otras tres cartas siguen contando. Esas cartas sobrantes se llaman kickers, y pueden decidir un showdown ajustado.',
        ],
        bullets: [
          'Carta alta (la más débil): sin par, sin escalera y sin color. Nómbrala por la carta más alta: A♠ K♦ J♣ 8♥ 4♠ es as alto.',
          'Un par: dos cartas de un valor más tres kickers. Q♠ Q♥ A♦ 9♣ 5♠ es un par de reinas.',
          'Doble par: dos pares distintos más un kicker. K♠ K♦ 7♣ 7♥ A♠ es reyes y sietes con kicker as.',
          // fourth bullet missing: falls back to English
        ],
        cards: { caption: 'Trío (8-8-8-K-7) le gana a doble par (K-K-7-7-8).', hero: ['2c', '2d'] },
      },
    ],
    quickCheck: {
      prompt: 'Un jugador tiene un par de doses. El otro tiene as alto. ¿Quién gana?',
      options: ['El jugador con el par.', 'El jugador con el as.', 'El jugador con más fichas.', 'Se reparten el bote.', 'Opción extra ignorada'],
      answerIndex: 3, // never read: the answer comes from English
      feedback: 'Compara primero las categorías de mano. Incluso el par más pequeño le gana a una mano cuya mejor categoría es carta alta.',
    },
    keyTakeaways: ['De la más débil a la más fuerte: carta alta, un par, doble par, trío.'],
    notAnEnglishKey: 'ignored',
  },
});
