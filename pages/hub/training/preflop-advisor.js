import TrainingGameEntry from '../../../src/components/training/TrainingGameEntry';

export default function PreflopAdvisorPage() {
  return (
    <TrainingGameEntry
        canonical="/hub/training/preflop-advisor"
        indexable={true}
      title="Preflop Decisions"
      description="Practice Choosing Which Hands To Play Before The Flop."
      gameId="cash-001"
      gameHref="/hub/training/arena/cash-001?level=1&source=preflop-advisor"
    />
  );
}
