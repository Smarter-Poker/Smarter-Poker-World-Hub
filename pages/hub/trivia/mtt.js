/**
 * MTT - MTT Scenarios Trivia
 * Route: /hub/trivia/mtt
 */

import SEOHead from '../../../src/components/seo/SEOHead';
import PublicDiscoverySection from '../../../src/components/seo/PublicDiscoverySection';
import FaqSection from '../../../src/components/seo/FaqSection';
import StrategyTrivia from '../../../src/components/trivia/StrategyTrivia';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { discoveryPageFor } from '../../../src/lib/seo/sitewideDiscoveryPages.mjs';
import { hubProductSchema } from '../../../src/lib/seo/hubPageSchema';

const PATH = '/hub/trivia/mtt';
const PAGE = discoveryPageFor(PATH);
const faqs = PAGE.faqs;

export default function MTTPage() {
    useTrainingBus('trivia-mtt');
    return (
        <TriviaErrorBoundary pageName="Trivia - MTT Scenarios">
            <SEOHead
                title="MTT Trivia"
                description="Test Multi Table Tournament Knowledge With Real MTT Situations And Decisions On Smarter.Poker. Read The Public Briefing, Then Sign In To Play."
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
            <div className="strategy-trivia-page">
                <StrategyTrivia mode="mtt" />
            </div>
        </TriviaErrorBoundary>
    );
}
