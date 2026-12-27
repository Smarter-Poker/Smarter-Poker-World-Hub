/** Spanish version of /tools/poker-odds-calculator. Not yet read by a native speaker. */
import { SpanishLanding } from '../../src/components/es/SpanishLanding';
import { hreflangPair } from '../../src/lib/seo/spanishPairs.mjs';

const PATH = '/es/calculadora-de-probabilidades-de-poker';

export default function CalculadoraDeProbabilidades() {
  return (
    <SpanishLanding
      path={PATH}
      english="/tools/poker-odds-calculator"
      alternates={hreflangPair(PATH)}
      appName="Calculadora De Probabilidades De Póker"
      title="Calculadora De Probabilidades De Póker"
      h1="Calculadora De Probabilidades De Póker Gratis"
      description="Calcula Gratis La Equity De Cada Mano En Hold'em, Omaha, PLO5, PLO6, Stud Y Razz. Añade La Mesa Y Las Cartas Muertas, Y Comparte El Resultado Con Un Enlace."
      lead="Elige Las Cartas De Cada Jugador Y Mira Qué Porcentaje Del Bote Le Corresponde A Cada Mano. Es Una De Las Únicas Calculadoras De PLO5 Y PLO6 Del Planeta. Es Gratis Y No Necesitas Una Cuenta. La Calculadora Está En Inglés, Pero Se Usa Tocando Las Cartas."
      cta={[
        { href: '/tools/poker-odds-calculator', label: 'Abrir La Calculadora' },
        { href: '/tools/poker-odds-calculator?game=plo5', label: 'Abrir En PLO5' },
        { href: '/tools/poker-odds-calculator?game=plo6', label: 'Abrir En PLO6' },
      ]}
      sections={[
        {
          title: '¿Qué Es La Equity?',
          text: 'Es La Parte Del Bote Que Ganaría Tu Mano, En Promedio, Si Se Repartieran Todas Las Cartas Que Faltan. Con Un 60% De Equity En Un Bote De 100, Tu Mano Vale 60 De Media. Si Hay Empate, El Bote Se Reparte Y Cada Jugador Suma Su Parte.',
        },
        {
          title: 'Cómo Se Calcula',
          items: [
            'Desde El Flop, La Calculadora Cuenta Todas Las Cartas Que Pueden Salir. El Resultado Es Exacto.',
            'Antes Del Flop, Reparte 10,000 Mesas Al Azar Y Da Una Estimación. Las Mismas Cartas Dan Siempre El Mismo Número.',
            'Las Cartas Muertas, Como Las De Un Jugador Que Las Enseñó Al Retirarse, Salen De La Baraja Antes De Calcular.',
          ],
        },
      ]}
      table={{
        title: 'Juegos Y Número De Jugadores',
        head: ['Juego', 'Cartas Por Jugador', 'Jugadores'],
        rows: [
          ["Texas Hold'em", '2', 'De 2 A 7'],
          ['Omaha (PLO4)', '4', 'De 2 A 7'],
          ['Omaha De Cinco Cartas (PLO5)', '5', 'De 2 A 4'],
          ['Omaha De Seis Cartas (PLO6)', '6', 'De 2 A 4'],
          ['Stud De Siete Cartas', 'De 3 A 7', 'De 2 A 7'],
          ['Razz', 'De 3 A 7', 'De 2 A 7'],
        ],
      }}
      stepsTitle="Cómo Usarla"
      steps={[
        'Elige El Juego En El Menú De Arriba.',
        'Toca Un Hueco Vacío Y Elige Las Cartas De Cada Jugador.',
        'Si Ya Salió El Flop, El Turn O El River, Añade Esas Cartas En "Board".',
        'Lee El Porcentaje Grande De Cada Mano: Esa Es Su Equity.',
        'Pulsa "Share Hand" Para Copiar Un Enlace Que Abre La Misma Mano.',
      ]}
      faqs={[
        { q: '¿La Calculadora Es Gratis?', a: 'Sí. Es Gratis Y Funciona Sin Crear Una Cuenta.' },
        { q: '¿Sirve Para Omaha De Cinco Y Seis Cartas?', a: 'Sí. Admite PLO5 Y PLO6 Con Un Máximo De Cuatro Jugadores, Además De PLO4 Con Hasta Siete.' },
        { q: '¿Por Qué En Omaha Hay Que Usar Dos Cartas De La Mano?', a: 'Es La Regla Del Juego: Exactamente Dos Cartas De Tu Mano Y Tres De La Mesa. La Calculadora Ya La Aplica.' },
        { q: '¿Puedo Poner La Calculadora En Mi Página Web?', a: 'Sí. En La Página De Widgets Hay Un Código Para Copiar Y Pegar, También Para PLO5 Y PLO6.' },
      ]}
      related={[
        { href: '/es/herramientas-poker', label: 'Todas Las Herramientas En Español' },
        { href: '/es/poker-academy', label: 'Academia De Póker En Español' },
        { href: '/tools/embeds', label: 'Widgets Para Tu Web (En Inglés)' },
        { href: '/research/plo5-plo6-starting-hand-equity', label: 'Tablas De Manos De PLO5 Y PLO6 (En Inglés)' },
      ]}
    />
  );
}
