import TrainingGameEntry from '../../../src/components/training/TrainingGameEntry';

export default function BluffCatcherPage() {
  return (
    <TrainingGameEntry
        canonical="/hub/training/bluff-catcher"
        indexable={true}
      title="Bluff Catcher"
      description="Calculate Break-Even Bluff Rates, Overbet Call Thresholds And Call EV."
      gameId="bluff-catcher"
      gameHref="/hub/training/arena/bluff-catcher?level=1&source=bluff-catcher"
    />
  );
}
