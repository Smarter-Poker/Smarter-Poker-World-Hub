/**
 * GTO - GTO Scenarios Trivia
 * Route: /hub/trivia/gto
 */

import SEOHead from '../../../src/components/seo/SEOHead';
import PublicDiscoverySection from '../../../src/components/seo/PublicDiscoverySection';
import FaqSection from '../../../src/components/seo/FaqSection';
import StrategyTrivia from '../../../src/components/trivia/StrategyTrivia';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { discoveryPageFor } from '../../../src/lib/seo/sitewideDiscoveryPages.mjs';
import { hubProductSchema } from '../../../src/lib/seo/hubPageSchema';

const PATH = '/hub/trivia/gto';
const PAGE = discoveryPageFor(PATH);
const faqs = PAGE.faqs;

export default function GTOPage() {
    useTrainingBus('trivia-gto');
    return (
        <TriviaErrorBoundary pageName="Trivia - GTO Master">
            <SEOHead
                title="GTO Trivia"
                description="Test GTO Knowledge With Game Theory Strategy Scenarios On Smarter.Poker. Read The Public Briefing And FAQ, Then Sign In To Play A Graded Run."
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
                <StrategyTrivia mode="gto" />
            </div>
        </TriviaErrorBoundary>
    );
}
