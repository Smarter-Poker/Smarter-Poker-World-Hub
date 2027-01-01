/**
 * ICM - ICM Scenarios Trivia
 * Route: /hub/trivia/icm
 */

import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import StrategyTrivia from '../../../src/components/trivia/StrategyTrivia';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import useTrainingBus from '../../../src/hooks/useTrainingBus';

export default function ICMPage() {
    useTrainingBus('trivia-icm');
    return (
        <TriviaErrorBoundary pageName="Trivia - ICM & Chip EV">
            <SEOHead
                title="ICM Trivia - Tournament Equity & Chip EV"
                description="ICM Poker Trivia On Smarter.Poker: Twenty Questions Where Chips And Prize Money Disagree, From The Bubble To The Final Table, Graded And Explained."
                canonical="/hub/trivia/icm"
            />
            {/* Reserves room for the fixed BottomNavBar (was an inline
                height override on .strategy-trivia that clipped the console
                foot under the nav bar on mobile). */}
            <div className="strategy-trivia-page">
                <StrategyTrivia mode="icm" />
                <HubPageSummary page="trivia-icm" />
            </div>
        </TriviaErrorBoundary>
    );
}
