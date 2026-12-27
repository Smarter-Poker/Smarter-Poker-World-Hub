import Link from 'next/link';
import { discoveryPageFor, SIGNUP_DIAMONDS_SENTENCE } from '../../lib/seo/sitewideDiscoveryPages.mjs';

const SECTION = {
  maxWidth: 760,
  margin: '28px auto 48px',
  padding: '0 16px 24px',
  color: '#e2e8f0',
  fontFamily: 'Inter, Montserrat, sans-serif',
};

const CARD = {
  background: '#0a1a2b',
  border: '1px solid rgba(56, 189, 248, 0.28)',
  padding: '18px 18px 8px',
  marginBottom: 16,
};

const H2 = {
  fontFamily: 'Montserrat, Inter, sans-serif',
  fontWeight: 800,
  fontStyle: 'italic',
  fontSize: 22,
  margin: '0 0 10px',
  color: '#f8fafc',
};

export default function PublicDiscoverySection({ path, page, headingAs = 'h2' }) {
  const entry = page || discoveryPageFor(path);
  if (!entry) return null;
  const title = headingAs === 'h1'
    ? <h1 id={`discovery-${entry.path}`} style={H2}>{entry.heading}</h1>
    : <h2 id={`discovery-${entry.path}`} style={H2}>{entry.heading}</h2>;

  return (
    <section style={SECTION} data-public-discovery={entry.path} aria-labelledby={`discovery-${entry.path}`}>
      <nav aria-label="Breadcrumb" style={{ marginBottom: 16, fontSize: 14 }}>
        <Link href="/hub">World Hub</Link>
        {' / '}
        {entry.kind === 'trivia' ? <Link href="/hub/trivia">Trivia</Link> : <Link href="/hub/training">Training</Link>}
        {' / '}
        <span>{entry.heading}</span>
      </nav>

      <div style={CARD}>
        {title}
        <p style={{ lineHeight: 1.6, marginTop: 0 }}>{entry.lead}</p>
        <p style={{ lineHeight: 1.6 }}><strong>Who It Is For. </strong>{entry.audience}</p>
      </div>

      <div style={CARD}>
        <h2 style={H2}>Key Features</h2>
        <ul>
          {entry.features.map((feature) => (
            <li key={feature} style={{ marginBottom: 8 }}>{feature}</li>
          ))}
        </ul>
      </div>

      <div style={CARD}>
        <h2 style={H2}>Frequently Asked Questions</h2>
        {entry.faqs.map((faq) => (
          <div key={faq.question} style={{ marginBottom: 14 }}>
            <h3 style={{ ...H2, fontSize: 18 }}>{faq.question}</h3>
            <p style={{ lineHeight: 1.6, marginTop: 0 }}>{faq.answer}</p>
          </div>
        ))}
      </div>

      <div style={CARD}>
        <h2 style={H2}>Facts</h2>
        <dl>
          {entry.facts.map(([label, value]) => (
            <div key={label} style={{ marginBottom: 8 }}>
              <dt style={{ fontWeight: 800 }}>{label}</dt>
              <dd style={{ margin: '4px 0 0' }}>{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div style={CARD}>
        <h2 style={H2}>Related Tools</h2>
        <ul>
          {entry.related.map((link) => (
            <li key={link.href} style={{ marginBottom: 8 }}>
              <Link href={link.href}>{link.label}</Link>
            </li>
          ))}
        </ul>
        <p>
          <Link href={`/auth/signup?redirect=${encodeURIComponent(entry.path)}`}>Create Free Account</Link>
          {' · '}
          {SIGNUP_DIAMONDS_SENTENCE}
        </p>
      </div>
    </section>
  );
}
