import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import PlayerSurveyApp from '../../src/components/player-survey/PlayerSurveyApp';
import { useRequireAuth } from '../../src/lib/authUtils';
import { SURVEY_MINUTES } from '../../src/lib/playerSurvey/constants.mjs';

export default function PlayerSurveyPage() {
  useRequireAuth('/hub/player-survey');
  return (
    <>
      <SEOHead
        title="Smarter.Poker Player Survey"
        description={`A ${SURVEY_MINUTES} Minute Player Survey Saved To Your Profile. We Never Sell This Data.`}
        canonical="/hub/player-survey"
      />
      <UniversalHeader />
      <PlayerSurveyApp />
    </>
  );
}
