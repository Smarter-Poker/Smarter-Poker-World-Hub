/**
 * "Competitor Details Checked <day>" with a link to every page we read.
 * `checked` comes from competitorSources() in src/content/compare/competitorSources.mjs.
 */
export default function CompetitorSources({ checked }) {
  if (!checked?.sources?.length) return null;
  return (
    <p style={{ fontSize: 13, lineHeight: 1.7, color: '#bdd0e2', margin: '12px 0 0' }}>
      {checked.label}:{' '}
      {checked.sources.map((source, i) => (
        <span key={source.url}>
          {i > 0 ? ', ' : ''}
          <a href={source.url} rel="nofollow noopener" style={{ color: '#38bdf8' }}>{source.title}</a>
        </span>
      ))}
    </p>
  );
}
