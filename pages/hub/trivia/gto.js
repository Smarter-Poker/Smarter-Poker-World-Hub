/**
 * GTO - GTO Scenarios Trivia
 * Route: /hub/trivia/gto
 */

import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import StrategyTrivia from '../../../src/components/trivia/StrategyTrivia';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import useTrainingBus from '../../../src/hooks/useTrainingBus';

export default function GTOPage() {
    useTrainingBus('trivia-gto');
    return (
        <TriviaErrorBoundary pageName="Trivia - GTO Master">
            <SEOHead
                title="GTO Trivia - Game Theory Scenarios"
                description="GTO Poker Trivia On Smarter.Poker: Twenty Game Theory Spots. Lock Your Decision, Then Read The Frequency Mix, Range Distribution And EV On File."
                canonical="/hub/trivia/gto"
            />
            {/* Reserves room for the fixed BottomNavBar (was an inline
                height override on .strategy-trivia that clipped the console
                foot under the nav bar on mobile). */}
            <div className="strategy-trivia-page">
                <StrategyTrivia mode="gto" />
                <HubPageSummary page="trivia-gto" />
            </div>
        </TriviaErrorBoundary>
    );
}
