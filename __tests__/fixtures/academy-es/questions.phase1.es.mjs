// Test fixture in the shape of src/content/academy/es/questions.phase1.es.mjs.
export const QUESTIONS_ES_PHASE_1 = Object.freeze({
  'pl-1': {
    prompt: 'En el showdown tienes Ah Kd y tu rival tiene As Js en un tablero Ac 8d 8s 4c 2h. ¿Quién gana el bote?',
    options: {
      a: 'Bote dividido: ambos tienen el mismo doble par del tablero',
      b: 'Ganas tú: ambos tienen ases y ochos, y tu kicker rey le gana a la jota',
      c: 'Gana el rival: las picas valen más que corazones y diamantes en Texas Holdem',
      d: 'Bote dividido: el 4c del tablero juega como quinta carta compartida',
    },
    explanation: 'En Holdem siempre armas la mejor mano de 5 cartas. Ambos tienen Ac-A-8d-8s, así que la quinta carta (el kicker) decide: tu Kd le gana a Js.',
    caption: 'Ambos forman doble par (ases y ochos): compara la quinta carta',
  },
  'pl-2': {
    prompt: '', // blank: falls back to English
    options: { a: 'Opción A en español', zz: 'not an option id: ignored' },
  },
});
