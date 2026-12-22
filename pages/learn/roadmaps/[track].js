/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  INDIVIDUAL PLAYER PROGRESSION ROADMAP PAGE (/learn/roadmaps/[track])
 * ═══════════════════════════════════════════════════════════════════════════════
 * Static detail page for each of the 5 player progression roadmaps with
 * phase-by-phase action checklists, integrated tool links, and HowTo + Article
 * + FAQPage + BreadcrumbList JSON-LD.
 *
 * House style: Title Case, zero em dashes.
 */

import React from 'react';
import AcademyShellHeader from '../../../src/components/training/academy/AcademyShellHeader';
import styles from '../../../src/components/training/academy/AcademyRoadmaps.module.css';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../../src/components/seo/AiPromptLauncher';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import AcademyContextualBridge from '../../../src/components/seo/AcademyContextualBridge';
import SmarterLearnBridgeCard from '../../../src/components/seo/SmarterLearnBridgeCard';
import {
  POKER_ROADMAPS,
  ROADMAPS_AS_OF,
  ROADMAPS_BASE_PATH,
  ROADMAPS_URL,
  getRoadmapBySlug,
  roadmapPath,
} from '../../../src/content/learn/roadmaps';

export async function getStaticPaths() {
  return {
    paths: POKER_ROADMAPS.map((r) => ({ params: { track: r.slug } })),
    fallback: 'blocking',
  };
}

export async function getStaticProps({ params }) {
  const roadmap = getRoadmapBySlug(params?.track);
  if (!roadmap) return { notFound: true };

  const otherRoadmaps = POKER_ROADMAPS.filter((r) => r.slug !== roadmap.slug).map((r) => ({
    slug: r.slug,
    code: r.code,
    name: r.name,
    duration: r.duration,
    graduationGoal: r.graduationGoal,
  }));

  return {
    props: {
      roadmap,
      otherRoadmaps,
    },
  };
}

export default function PokerRoadmapDetailPage({ roadmap, otherRoadmaps = [] }) {
  const canonicalPath = roadmapPath(roadmap.slug);
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;

  const jsonLd = [
    {
      '@type': 'Article',
      '@id': `${canonicalUrl}#article`,
      headline: roadmap.h1,
      name: roadmap.title,
      description: roadmap.summary,
      url: canonicalUrl,
      inLanguage: 'en-US',
      datePublished: ROADMAPS_AS_OF,
      dateModified: ROADMAPS_AS_OF,
      isAccessibleForFree: true,
      author: { '@id': 'https://smarter.poker/#organization' },
      publisher: { '@id': 'https://smarter.poker/#organization' },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', 'header p:first-of-type'],
      },
    },
    {
      '@type': 'HowTo',
      '@id': `${canonicalUrl}#howto`,
      name: roadmap.name,
      description: roadmap.summary,
      step: (roadmap.milestones || []).map((m, idx) => ({
        '@type': 'HowToStep',
        position: idx + 1,
        name: m.phase,
        text: `${m.objective} ${m.actionItems.join(' ')}`,
      })),
    },
    {
      '@type': 'FAQPage',
      '@id': `${canonicalUrl}#faq`,
      mainEntity: (roadmap.faqs || []).map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: f.a,
        },
      })),
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${canonicalUrl}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Learn Poker', item: 'https://smarter.poker/learn' },
        { '@type': 'ListItem', position: 3, name: 'Progression Roadmaps', item: ROADMAPS_URL },
        { '@type': 'ListItem', position: 4, name: roadmap.name, item: canonicalUrl },
      ],
    },
  ];

  const roadmapMetaDesc = (() => {
    const base = String(roadmap.summary || '').trim();
    if (base.length >= 115) return base;
    const combined = `${base} Follow free GTO drills, bankroll milestones, and Poker Academy lessons on Smarter.Poker.`;
    return combined.length <= 160 ? combined : `${combined.slice(0, 157).replace(/\s+\S*$/, '')}...`;
  })();

  return (
    <div className={`smarterdesign ${styles.page}`}>
      <SEOHead
        title={roadmap.title}
        description={roadmapMetaDesc}
        canonical={canonicalPath}
        jsonLd={jsonLd}
      />

      <UniversalHeader pageDepth={3} />

      <main className={styles.main}>
        <AcademyShellHeader activeTab="study" pageTitle={roadmap.name}
          helpContent={<p>Open A Milestone To See The Actions For That Stage. You Can Revisit Earlier Stages At Any Time.</p>} />
        <div className={styles.links}><Link className="sd-button" href={ROADMAPS_BASE_PATH}>All Roadmaps</Link></div>
        <section>
          <p>{roadmap.duration} · {roadmap.startingPoint}</p>
          <p>{roadmap.summary}</p>
          <p><strong>Practice Goal</strong> · {roadmap.graduationGoal}</p>
        </section>
        <section className={styles.list} aria-label="Study milestones">
          {roadmap.milestones.map((milestone, index) => (
            <details key={milestone.phase} open={index === 0} className="sd-panel">
              <summary>{milestone.phase}</summary>
              <p>{milestone.objective}</p>
              <ul>{milestone.actionItems.map((item) => <li key={item}>{item}</li>)}</ul>
              <div className={styles.links}>{milestone.recommendedLinks.map((link) =>
                (link.href === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(link.href))
                  ? <a key={link.href} className="sd-button" href={link.href}>{link.label}</a>
                  : <Link key={link.href} className="sd-button" href={link.href}>{link.label}</Link>
              )}</div>
            </details>
          ))}
        </section>
        <details className="sd-panel">
          <summary>More Roadmaps And References</summary>
          <div className={styles.links}>
            {otherRoadmaps.map((peer) => <Link key={peer.slug} className="sd-button" href={roadmapPath(peer.slug)}>{peer.name}</Link>)}
            <Link className="sd-button" href="/learn/stakes">Stakes Guide</Link>
            <Link className="sd-button" href="/learn/positions">Table Positions</Link>
            <Link className="sd-button" href="/tools">Poker Calculators</Link>
            <Link className="sd-button" href="/learn">Learn Poker</Link>
            <Link className="sd-button" href="/">Smarter.Poker</Link>
          </div>
        </details>
        <SmarterLearnBridgeCard
          clusterType="roadmaps"
          slug={roadmap.slug}
          label={roadmap.name || roadmap.h1}
          redirectPath={canonicalPath}
        />
        <AcademyContextualBridge topic="roadmaps" />
        <SmarterAccountUnlockGate
          variant="study-deck"
          context={`learn-roadmap-${roadmap.slug}`}
          title="Save This Progression Roadmap & Track Weekly GTO Milestones Free"
          redirectPath={canonicalPath}
        />


        <details className="sd-panel">
          <summary>Study Questions</summary>
          {roadmap.faqs.map(({ q, a }) => <div key={q}><h3>{q}</h3><p>{a}</p></div>)}
        </details>
        <CitationBacklinkBox
          title={roadmap.title}
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel={roadmap.code}
          badgeValue={roadmap.duration}
          summary={roadmap.summary}
          publishedYear="2026"
          slug={`roadmap-${roadmap.slug}`}
        />

        <AiPromptLauncher
          title={roadmap.title}
          canonicalUrl={canonicalUrl}
          canonicalPath={canonicalPath}
          markdownUrl={`/learn/roadmaps/${roadmap.slug}.md`}
        />
      </main>
    </div>
  );
}
