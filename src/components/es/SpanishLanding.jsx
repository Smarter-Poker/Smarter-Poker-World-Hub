/**
 * A Spanish version of one English page: same facts, its own hreflang pair.
 *
 * `english` is the page it translates. Both pages must name each other
 * (src/lib/seo/spanishPairs.mjs), or search engines ignore the pair. Pinned by
 * __tests__/spanish-pages-pair-both-ways.law.test.mjs.
 */
import shell from '../tools/ToolPageShell.module.css';
import Link from 'next/link';
import SEOHead from '../seo/SEOHead';
import AiQuickAnswerBox from '../seo/AiQuickAnswerBox';
import SmarterAccountUnlockGate from '../seo/SmarterAccountUnlockGate';
import SmarterExitIntentOffer from '../seo/SmarterExitIntentOffer';
import UniversalHeader from '../ui/UniversalHeader';

/** The share picture's font has no accents and drops the letters that carry them. */
const plainLatin = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const SITE = 'https://smarter.poker';

export function SpanishLanding({ path, english, alternates, title, h1, description, lead, cta, sections, table, steps, stepsTitle, faqs, related, appName }) {
  const url = `${SITE}${path}`;
  const contextSlug = String(path || 'es-landing').replace(/^\/+/, '').replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': `${url}#page`, url, name: h1, description, inLanguage: 'es', isPartOf: { '@id': `${SITE}/#website` }, publisher: { '@id': `${SITE}/#organization` } },
      { '@type': 'SoftwareApplication', '@id': `${url}#app`, name: appName, url, description, inLanguage: 'es', applicationCategory: 'UtilitiesApplication', operatingSystem: 'Web', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } },
      { '@type': 'FAQPage', '@id': `${url}#faq`, inLanguage: 'es', mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: SITE },
        { '@type': 'ListItem', position: 2, name: 'Herramientas De Póker', item: `${SITE}/es/herramientas-poker` },
        { '@type': 'ListItem', position: 3, name: h1, item: url },
      ] },
    ],
  };
  return (
    <div lang="es">
      <SEOHead
        title={title}
        description={description}
        canonical={path}
        hreflangAlternates={alternates}
        ogImage={`/api/og/tool-card?tool=features&title=${encodeURIComponent(plainLatin(appName))}`}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <div className={`smarterdesign sd-tool-page ${shell.page}`}>
        <main id="main-content" className={`sd-tool-main ${shell.main}`}>
          <nav aria-label="Ruta De Navegación" style={{ marginBottom: 14 }}>
            <Link href="/">Smarter.Poker</Link> / <Link href="/es/herramientas-poker">Herramientas De Póker</Link> / <span aria-current="page">{h1}</span>
          </nav>
          <section className="sd-panel sd-tool-panel">
            <h1 className={`sd-tool-h1 ${shell.h1}`}>{h1}</h1>
            <p className="sd-tool-lead">{lead}</p>
            <div className="sd-tool-links">
              {cta.map((c, i) => <Link key={c.href} href={c.href} className={`sd-button${i === 0 ? ' sd-primary' : ''}`}>{c.label}</Link>)}
              <Link href={english} hrefLang="en" className="sd-button">Ver Esta Página En Inglés</Link>
            </div>
          </section>
          <AiQuickAnswerBox
            label="Respuesta Rapida (2027)"
            summary={lead || description}
            links={[
              { href: '/es/herramientas-poker', label: 'Calculadoras De Poker En Espanol' },
              { href: english, label: 'English Version' },
            ]}
          />
          {sections.map((s) => (
            <section key={s.title} className="sd-panel sd-tool-panel">
              <h2 className="sd-section-title">{s.title}</h2>
              {s.text && <p>{s.text}</p>}
              {s.items && <ul>{s.items.map((item) => <li key={item}>{item}</li>)}</ul>}
            </section>
          ))}
          {table && (
            <section className="sd-panel sd-tool-panel">
              <h2 className="sd-section-title">{table.title}</h2>
              <div className="sd-tool-table-frame">
                <table className="sd-tool-table sd-stack">
                  <thead><tr>{table.head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                  <tbody>
                    {table.rows.map((row) => (
                      <tr key={row[0]}>{row.map((cell, i) => <td key={table.head[i]} data-label={table.head[i]} className={i ? undefined : 'sd-cell-head'}>{cell}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <section className="sd-panel sd-tool-panel">
            <h2 className="sd-section-title">{stepsTitle}</h2>
            <ol>{steps.map((s) => <li key={s}>{s}</li>)}</ol>
          </section>
          <section className="sd-panel sd-tool-panel">
            <h2 className="sd-section-title">Preguntas Frecuentes</h2>
            {faqs.map((f) => <div key={f.q}><h3>{f.q}</h3><p>{f.a}</p></div>)}
          </section>
          <section className="sd-panel sd-tool-related">
            <h2 className="sd-section-title">Sigue Leyendo</h2>
            <div className="sd-tool-links">
              {related.map((r) => <Link key={r.href} href={r.href} className="sd-button">{r.label}</Link>)}
            </div>
          </section>
          <SmarterAccountUnlockGate
            variant="calculator-pro"
            context={contextSlug}
            redirectPath={path}
          />
          <SmarterExitIntentOffer
            context={contextSlug}
            redirectPath={path}
            headline="Antes De Salir: Reclama 500 Diamantes Gratis En Smarter.Poker"
            subline="Crea Tu Cuenta Gratis Para Guardar Tus Calculadoras, Registros Y Alertas De Torneos."
          />
        </main>
      </div>
    </div>
  );
}
