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
        description="Play Realistic Final Table ICM Poker Spots, Practice Bubble Pressure And Pay-Jump Decisions, And Review GTO EV Loss Free On Smarter.Poker."
        gameId="final-table-sim"
        gameHref="/hub/training/arena/final-table-sim?level=1&source=final-table-sim"
        canonical="/hub/training/final-table-sim"
        indexable={true}
      />
      <HubPageSummary page="training-final-table-sim" />
    </>
  );
}
