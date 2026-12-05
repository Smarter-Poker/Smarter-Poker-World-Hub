/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  5 POKER PLAYER PROGRESSION ROADMAPS DIRECTORY (/learn/roadmaps)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive curriculum hub covering 5 step-by-step poker progression tracks:
 * Beginner to $1/$3 Live, $1/$3 Reg to $2/$5-$5/$10 Pro, Weekend MTT to Circuit
 * Grinder, NLH to PLO Specialist, and Home Game Host to Club Commander Director.
 *
 * House style: Title Case, zero em dashes.
 */

import React from 'react';
import { ChevronRight } from 'lucide-react';
import BankrollImageHeader from '../../../src/components/bankroll/BankrollImageHeader';
import AcademyCourseNav from '../../../src/components/training/academy/AcademyCourseNav';
import styles from '../../../src/components/training/academy/AcademyRoadmaps.module.css';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../../src/components/seo/AiPromptLauncher';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import AcademyContextualBridge from '../../../src/components/seo/AcademyContextualBridge';
import {
  POKER_ROADMAPS,
  ROADMAPS_AS_OF,
  ROADMAPS_BASE_PATH,
  ROADMAPS_URL,
  roadmapPath,
} from '../../../src/content/learn/roadmaps';

const DIRECTORY_FAQS = [
  { q: 'Where Should I Start?', a: 'If you have never played a hand, open the beginner course. Once you know the rules, choose a study plan for the kind of game you want to play.' },
  { q: 'Do I Need To Finish Every Roadmap?', a: 'Choose one that matches your interests. Each plan has its own milestones and practice links.' },
];

export default function PokerRoadmapsIndexPage() {
  const jsonLd = [
    {
      '@type': 'CollectionPage',
      '@id': `${ROADMAPS_URL}#collection`,
      name: 'Poker Study Roadmaps',
      description:
        'Five study plans for live cash games, tournaments, Omaha and home games, with practice steps and references.',
      url: ROADMAPS_URL,
      inLanguage: 'en-US',
      dateModified: ROADMAPS_AS_OF,
      isPartOf: { '@id': 'https://smarter.poker/#website' },
      publisher: { '@id': 'https://smarter.poker/#organization' },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', 'header p:first-of-type'],
      },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: POKER_ROADMAPS.length,
        itemListElement: POKER_ROADMAPS.map((r, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: r.name,
          url: `https://smarter.poker${roadmapPath(r.slug)}`,
        })),
      },
    },
    {
      '@type': 'FAQPage',
      '@id': `${ROADMAPS_URL}#faq`,
      mainEntity: DIRECTORY_FAQS.map((f) => ({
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
      '@id': `${ROADMAPS_URL}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Learn Poker', item: 'https://smarter.poker/learn' },
        { '@type': 'ListItem', position: 3, name: 'Player Progression Roadmaps', item: ROADMAPS_URL },
      ],
    },
  ];

  return (
    <div className={`smarterdesign ${styles.page}`}>
      <SEOHead
        title="Poker Player Progression Roadmaps Guide"
        description="Choose a poker study plan for live cash, tournaments, Omaha or hosting a home game. Each plan includes milestones and practice links."
        canonical={ROADMAPS_BASE_PATH}
        jsonLd={jsonLd}
      />

      <UniversalHeader pageDepth={2} />

      <main className={styles.main}>
        <AcademyCourseNav current="roadmaps" compact />
        <BankrollImageHeader art="training-skill-tree" title="Poker Study Roadmaps"
          helpContent={<p>Pick One Plan. Open Its First Milestone For A Short Checklist And Links To Practice.</p>} />
        <section>
          <p>New To Poker? Start In The Academy To Learn The Cards And Play Your First Hand. These Five Study Plans Are Here When You Want To Go Further.</p>
          <Link className="sd-button sd-primary" href="/hub/poker-academy">Open Beginner Course</Link>
        </section>
        <section className={styles.list} aria-label="Choose a study plan">
          {POKER_ROADMAPS.map((track) => (
            <Link key={track.slug} href={roadmapPath(track.slug)} className={`sd-panel ${styles.track}`}>
              <strong>{track.name}</strong><ChevronRight aria-hidden="true" />
              <small>{track.duration}</small>
            </Link>
          ))}
        </section>
        <details className="sd-panel">
          <summary>Study References</summary>
          <div className={styles.links}>
            <Link className="sd-button" href="/learn/stakes">Stakes Guide</Link>
            <Link className="sd-button" href="/learn/positions">Table Positions</Link>
            <Link className="sd-button" href="/learn/poker-math">Poker Math</Link>
            <Link className="sd-button" href="/learn/cheat-sheets">Cheat Sheets</Link>
            <Link className="sd-button" href="/tools">Poker Calculators</Link>
            <Link className="sd-button" href="/learn">Learn Poker</Link>
            <Link className="sd-button" href="/">Smarter.Poker</Link>
          </div>
        </details>
        <details className="sd-panel">
          <summary>Roadmap Questions</summary>
          {DIRECTORY_FAQS.map(({ q, a }) => <div key={q}><h3>{q}</h3><p>{a}</p></div>)}
        </details>
        <AcademyContextualBridge topic="roadmaps" />
        <SmarterAccountUnlockGate
          variant="study-deck"
          context="learn-roadmaps-index"
          title="Save Your Poker Progression Track & Unlock 107 Free GTO Games"
          redirectPath={ROADMAPS_BASE_PATH}
        />


        <CitationBacklinkBox
          title="Poker Study Roadmaps"
          canonicalUrl={ROADMAPS_URL}
          badgeType="gto"
          badgeLabel="5 Progression Tracks"
          badgeValue="90-Day & 6-Month Blueprints"
          summary="Five study plans for live cash games, tournaments, Omaha and home games, with practice steps and references."
          publishedYear="2026"
          slug="poker-player-progression-roadmaps"
        />

        <AiPromptLauncher
          title="Poker Player Progression Roadmaps"
          canonicalUrl={ROADMAPS_URL}
          canonicalPath={ROADMAPS_BASE_PATH}
          markdownUrl="/learn/roadmaps.md"
        />
      </main>
    </div>
  );
}
