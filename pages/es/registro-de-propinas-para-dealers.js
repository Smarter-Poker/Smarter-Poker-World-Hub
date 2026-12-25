/** Spanish version of /features/poker-dealer-toke-tracker. Not yet read by a native speaker. */
import { SpanishLanding } from '../../src/components/es/SpanishLanding';
import { hreflangPair } from '../../src/lib/seo/spanishPairs.mjs';

const PATH = '/es/registro-de-propinas-para-dealers';

export default function RegistroDePropinas() {
  return (
    <SpanishLanding
      path={PATH}
      english="/features/poker-dealer-toke-tracker"
      alternates={hreflangPair(PATH)}
      appName="Registro De Propinas Para Dealers De Póker"
      title="Registro De Propinas Para Dealers De Póker"
      h1="Registro De Propinas Para Dealers De Póker"
      description="Apunta Gratis Tus Propinas Mesa Por Mesa. Mira Cuánto Ganas Por Cada Down Y Por Hora, Compara Salas Y Guarda Un Resumen Anual En PDF Para Tus Impuestos."
      lead="Apunta Lo Que Ganas En Cada Down, Desde El Teléfono Y Sin Pagar Nada. El Toke Tracker Suma Tus Propinas Y Te Enseña Cuánto Ganas Por Down Y Por Hora. Necesitas Una Cuenta Gratis. La Aplicación Está En Inglés."
      cta={[
        { href: '/auth/signup?redirect=%2Fhub%2Ftoke-tracker%2Fshift&src=es-toke', label: 'Apuntar Mi Primer Down' },
        { href: '/hub/toke-tracker', label: 'Abrir El Toke Tracker' },
      ]}
      sections={[
        {
          title: 'Qué Puedes Hacer',
          items: [
            'Apuntar Cada Down Con La Mesa, El Juego Y La Propina, En Cash O En Torneo.',
            'Ver Tu Promedio Por Down Y Por Hora.',
            'Organizar Tus Turnos En Un Calendario.',
            'Comparar Lo Que Ganas En Distintas Salas.',
            'Imprimir El Resumen Del Año O Guardarlo En PDF.',
          ],
        },
        {
          title: 'Dos Palabras Que Verás En La Aplicación',
          items: [
            '"Down": El Rato Que Un Dealer Reparte En Una Mesa Antes De Cambiar A Otra. Suele Durar 30 Minutos.',
            '"Toke": La Propina Que Los Jugadores Le Dan Al Dealer.',
          ],
        },
      ]}
      stepsTitle="Cómo Funciona"
      steps={[
        'Empieza Tu Turno Al Llegar A La Sala.',
        'Al Terminar Cada Down, Apunta La Mesa, El Juego Y La Propina.',
        'Revisa Tus Totales Del Día Y Del Mes.',
        'Al Final Del Año, Imprime El Resumen O Guárdalo En PDF.',
      ]}
      faqs={[
        { q: '¿El Toke Tracker Es Gratis?', a: 'Sí. No Tiene Suscripción Ni Compras Dentro De La Aplicación.' },
        { q: '¿Tengo Que Descargar Una Aplicación?', a: 'No. Funciona En El Navegador Del Teléfono, De La Tableta O Del Ordenador.' },
        { q: '¿Me Sirve Para Los Impuestos De Estados Unidos?', a: 'Te Da Un Registro Con Fechas Y Un Resumen Anual Que Puedes Entregar A Tu Asesor. El Informe Mensual De Propinas A Tu Empleador Es Aparte: Usa El Método Que Te Indique Tu Sala. Esto No Es Asesoría Fiscal.' },
        { q: '¿Qué Hago Si La Sala Reporta Una Cantidad Distinta?', a: 'Compara Tu Total Del Mes Con Tu Recibo De Pago Y Busca El Día En Que No Coinciden. Una Diferencia Con Fecha Es Más Fácil De Aclarar Con Nóminas.' },
      ]}
      related={[
        { href: '/es/herramientas-poker', label: 'Todas Las Herramientas En Español' },
        { href: '/es/club-commander', label: 'Club Commander En Español' },
        { href: '/compare/best-poker-dealer-toke-tracker-apps', label: 'Aplicaciones Para Dealers Comparadas (En Inglés)' },
      ]}
    />
  );
}
