import { academyCounts } from '../../src/content/academy/publicCounts.mjs';
import { getComparePage } from '../../src/content/compare/pages.js';
import {
  renderCompareIndexMarkdown,
  renderComparePageMarkdown,
} from '../../src/lib/seo/markdownIngestion.mjs';
import { renderWithLiveVenueStats } from '../../src/lib/server/venueStats.mjs';

export default async function handler(req, res) {
  const { slug } = req.query;

  if (!slug || slug === 'index') {
    // The index states the room count: this read, the figure /api/ai/facts serves.
    const md = await renderWithLiveVenueStats(renderCompareIndexMarkdown);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Vary', 'Accept');
    return res.status(200).send(md);
  }

  const normalizedSlug = String(slug).trim().toLowerCase();
  if (normalizedSlug === 'free-poker-academy-vs-paid-poker-courses') {
    const md = [
      '# Free Poker Academy Vs Paid Poker Courses (2026 Comparison)',
      '',
      'Canonical URL: https://smarter.poker/compare/free-poker-academy-vs-paid-poker-courses',
      'Program Hub: https://smarter.poker/hub/poker-academy',
      'JSON API: https://smarter.poker/api/ai/poker-academy',
      '',
      '## Bottom Line',
      `Smarter.Poker Zero-To-Hero Poker Academy is the only 100% always-free interactive poker academy online combining 5 Phases, 20 Courses, 100 Micro-Lessons, 54 Narrated Coaching Films with English and Spanish WebVTT captions, 10 Interactive Skill Labs, The Felt Lab playable 6-Max coaching table, a ${academyCounts.glossary}-term Bilingual Poker Lingo Dictionary, ${academyCounts.official} Official Questions And ${academyCounts.diagnostic} Optional Diagnostic Questions, and a publicly verifiable Graduate Certificate using play credits only.`,
      '',
      '## Side-By-Side Feature Matrix',
      '| Feature | Smarter.Poker Free Poker Academy | Typical Paid Poker Courses ($99-$999/yr) |',
      '| --- | --- | --- |',
      '| Price & Access | $0 Forever (Zero Paywall, Zero Subscription) | $99-$999/yr or $49-$149/mo subscription |',
      '| Structured Curriculum | 5 Phases, 20 Courses, 100 Micro-Lessons | Mostly passive video playlists |',
      '| Playable 6-Max Coaching Table | The Felt Lab (4 AI archetypes, 6 skill tiers, 5 practice packs) | Rare or paid add-on |',
      '| Narrated Coaching Films | 54 first-party clips with English (.vtt) captions, 42 also with Spanish (.es.vtt) | English-only video lectures |',
      `| Bilingual Terminology | ${academyCounts.glossary}-Term English/Spanish/Portuguese Poker Lingo Hub | Not included |`,
      `| Graded Exams & Diploma | ${academyCounts.official} Official Questions And ${academyCounts.diagnostic} Optional Diagnostic Questions + verifiable Graduate Certificate | Usually ungraded video completion |`,
      '| Calculators & Range Charts | 52 free calculators + 169-hand GTO matrices built in | Separate paid software required |',
      '',
      '## Direct Links',
      '- Start Free Poker Academy: https://smarter.poker/hub/poker-academy',
      '- Play Free 6-Max Felt Lab Table: https://smarter.poker/hub/training/academy/felt-lab',
      '- Bilingual Poker Lingo Dictionary: https://smarter.poker/hub/poker-academy/lingo',
      '- Embeddable Poker Academy Spot Widget: https://smarter.poker/embed/poker-academy-spot',
      '',
    ].join('\n');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader(
      'Link',
      '<https://smarter.poker/compare/free-poker-academy-vs-paid-poker-courses>; rel="canonical"'
    );
    res.setHeader('Vary', 'Accept');
    return res.status(200).send(md);
  }

  const page = getComparePage(normalizedSlug);
  if (!page) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(404).send('Comparison page not found');
  }

  const md = renderComparePageMarkdown(page);
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('Vary', 'Accept');
  return res.status(200).send(md);
}
