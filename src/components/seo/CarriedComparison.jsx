import React from 'react';
import Link from 'next/link';
import { COMPARE_CSS } from '../compare/CompareStyles';

/**
 * The sourced table, findings, questions and sources of a comparison that was
 * merged into this page. The data comes from carriedComparisonFor() on the
 * server (src/lib/seo/carriedComparison.mjs); the look is the /compare kit's.
 */
export default function CarriedComparison({ comparison }) {
  if (!comparison) return null;
  const { table } = comparison;
  return (
    <section
      data-testid="carried-comparison"
      aria-labelledby="carried-comparison-heading"
      style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 22, margin: '0 0 24px' }}
    >
      <style dangerouslySetInnerHTML={{ __html: COMPARE_CSS }} />
      <h2 id="carried-comparison-heading" style={{ fontSize: 21, color: '#f8fafc', margin: '0 0 10px' }}>
        What Each Source Says
      </h2>
      <p className="cmp-body">{comparison.summary}</p>
      <p className="cmp-checked">{comparison.checked}</p>
      <p className="cmp-body">{comparison.intro}</p>
      <p className="cmp-disclosure">{comparison.disclosure}</p>

      <div className="cmp-table-wrap" style={{ overflowX: 'auto' }}>
        <table className="cmp-table">
          <caption>{table.caption}</caption>
          <thead>
            <tr>
              <th scope="col">{table.subjectLabel}</th>
              {table.columns.map((label) => <th scope="col" key={label}>{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.name} className={row.own ? 'cmp-own' : undefined}>
                <th scope="row">{row.name}</th>
                {row.cells.map((cell, index) => (
                  <td key={table.columns[index]} data-label={table.columns[index]} className={cell.unknown ? 'cmp-unknown' : undefined}>
                    {cell.value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {comparison.sections.map((section) => (
        <React.Fragment key={section.heading}>
          <h3 className="cmp-h3">{section.heading}</h3>
          {section.paragraphs.map((text) => <p key={text} className="cmp-body">{text}</p>)}
          {section.bullets.length > 0 && (
            <ul className="cmp-list">
              {section.bullets.map((text) => <li key={text}>{text}</li>)}
            </ul>
          )}
        </React.Fragment>
      ))}

      {comparison.faqs.map((item) => (
        <React.Fragment key={item.q}>
          <h3 className="cmp-h3">{item.q}</h3>
          <p className="cmp-body">{item.a}</p>
        </React.Fragment>
      ))}

      {comparison.glossary.length > 0 && (
        <>
          <h3 className="cmp-h3">Terms Used Here</h3>
          <ul className="cmp-list">
            {comparison.glossary.map((term) => (
              <li key={term.href}><Link href={term.href} className="cmp-link">{term.label}</Link></li>
            ))}
          </ul>
        </>
      )}

      <h3 className="cmp-h3">Sources</h3>
      <p className="cmp-body">{comparison.sourcesNote}</p>
      <ol className="cmp-sources">
        {comparison.sources.map((source) => (
          <li key={source.url}><a href={source.url} rel="nofollow noopener">{source.title}</a></li>
        ))}
      </ol>
    </section>
  );
}
