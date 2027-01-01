/**
 * CASH - CASH Scenarios Trivia
 * Route: /hub/trivia/cash
 */

import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import StrategyTrivia from '../../../src/components/trivia/StrategyTrivia';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import useTrainingBus from '../../../src/hooks/useTrainingBus';

export default function CASHPage() {
    useTrainingBus('trivia-cash');
    return (
        <TriviaErrorBoundary pageName="Trivia - Cash Game">
            <SEOHead
                title="Cash Game Trivia - Deep Stack Scenarios"
                description="Cash Game Trivia On Smarter.Poker: Twenty Questions On Real Cash Table Decisions, With Stakes, Stacks, Position And Pot In View, Graded And Explained."
                canonical="/hub/trivia/cash"
            />
            {/* Reserves room for the fixed BottomNavBar (was an inline
                height override on .strategy-trivia that clipped the console
                foot under the nav bar on mobile). */}
            <div className="strategy-trivia-page">
                <StrategyTrivia mode="cash" />
                <HubPageSummary page="trivia-cash" />
            </div>
        </TriviaErrorBoundary>
    );
}
