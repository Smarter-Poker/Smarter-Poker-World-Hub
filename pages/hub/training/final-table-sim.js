// TRAIN-FTS-A11Y-1: The shared entry provides the heading and labeled Play control.
// This route is listed in _app's TRAINING_ROUTES_WITH_HEADER (the page owns the
// global header), so it mounts UniversalHeader itself, as blind-defense does.
import TrainingGameEntry from '../../../src/components/training/TrainingGameEntry';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';

export default function FinalTableSimPage() {
  return (
    <>
      <UniversalHeader pageDepth={2} />
      <TrainingGameEntry
        title="Final Table Sim"
        description="Practice The Math Behind Final Table Pay-Jump Decisions. Calculate Payout Differences, ICM Prize Equity And Break-Even Win Rates On Smarter.Poker."
        gameId="final-table-sim"
        gameHref="/hub/training/arena/final-table-sim?level=1&source=final-table-sim"
        canonical="/hub/training/final-table-sim"
        indexable={true}
      />
      <HubPageSummary page="training-final-table-sim" />
    </>
  );
}
