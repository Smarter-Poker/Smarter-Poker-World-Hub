/**
 * AcademyPlacementOffer.jsx: "Already Know The Rules? Take The Placement
 * Test" on the Academy home, for a learner who has not started Course 1
 * (progress.placementTest.eligible, decided on the server). The test itself
 * is a full page: /hub/training/academy/placement-test.
 */
import React from 'react';
import Link from 'next/link';
import { FIRST_LESSON_HREF } from '../../../content/academy/lessonRegistry.mjs';
import ui from './AcademyLearningFeatures.module.css';

export const PLACEMENT_TEST_HREF = '/hub/training/academy/placement-test';

export default function AcademyPlacementOffer() {
  return (
    <section className={`sd-panel ${ui.panel}`} aria-labelledby="academy-placement-offer" data-academy-placement-offer="">
      <div className={ui.kicker}>Ten Questions · About Three Minutes</div>
      <h2 id="academy-placement-offer" className={ui.title}>Already Know The Rules? Take The Placement Test</h2>
      <p className={ui.lead}>
        Score 8 Or More And Skip The Chapter 1 Lessons You Prove. New To Poker? Start With Lesson 1. It Begins With The Very First Card.
      </p>
      <div className={ui.actions}>
        <Link className="sd-button sd-primary" href={PLACEMENT_TEST_HREF}>Take The Placement Test</Link>
        <Link className="sd-button" href={FIRST_LESSON_HREF}>Start Lesson 1</Link>
      </div>
      <p className={ui.note}>One Try Per Account, Before Your First Lesson. It Credits Lessons Only, Not Quizzes Or Diamonds.</p>
    </section>
  );
}
