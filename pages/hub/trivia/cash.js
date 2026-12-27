/**
 * CASH - CASH Scenarios Trivia
 * Route: /hub/trivia/cash
 */

import SEOHead from '../../../src/components/seo/SEOHead';
import PublicDiscoverySection from '../../../src/components/seo/PublicDiscoverySection';
import FaqSection from '../../../src/components/seo/FaqSection';
import StrategyTrivia from '../../../src/components/trivia/StrategyTrivia';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { discoveryPageFor } from '../../../src/lib/seo/sitewideDiscoveryPages.mjs';
import { hubProductSchema } from '../../../src/lib/seo/hubPageSchema';

const PATH = '/hub/trivia/cash';
const PAGE = discoveryPageFor(PATH);
const faqs = PAGE.faqs;

export default function CASHPage() {
    useTrainingBus('trivia-cash');
    return (
        <TriviaErrorBoundary pageName="Trivia - Cash Game">
            <SEOHead
                title="Cash Game Trivia"
                description="Test Cash Game Knowledge With Deep Stack Scenarios, Implied Odds And Table Dynamics On Smarter.Poker. Read The Public Briefing, Then Play."
                canonical={PATH}
                jsonLd={{
                    '@context': 'https://schema.org',
                    '@graph': hubProductSchema({
                        path: PATH,
                        name: PAGE.title,
                        description: PAGE.description,
                        trail: PAGE.trail,
                        faqs,
                    }),
                }}
            />
            <PublicDiscoverySection page={PAGE} headingAs="h1" />
            <FaqSection faqs={faqs} />
            {/* Reserves room for the fixed BottomNavBar (was an inline
                height override on .strategy-trivia that clipped the console
                foot under the nav bar on mobile). */}
            <div className="strategy-trivia-page">
                <StrategyTrivia mode="cash" />
            </div>
        </TriviaErrorBoundary>
    );
}
