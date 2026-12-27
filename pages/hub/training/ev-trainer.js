import TrainingGameEntry from '../../../src/components/training/TrainingGameEntry';

export default function EvTrainerPage() {
  return (
    <TrainingGameEntry
        canonical="/hub/training/ev-trainer"
        indexable={true}
      title="Expected Value"
      description="Practice Choosing The Action With The Best Long-Term Value."
      gameId="adv-006"
      gameHref="/hub/training/arena/adv-006?level=1&source=ev-trainer"
    />
  );
}
