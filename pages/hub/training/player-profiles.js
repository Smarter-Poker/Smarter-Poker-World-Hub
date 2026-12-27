import TrainingGameEntry from '../../../src/components/training/TrainingGameEntry';

export default function PlayerProfilesPage() {
  return (
    <TrainingGameEntry
        canonical="/hub/training/player-profiles"
        indexable={true}
      title="Population Reads"
      description="Practice Adjusting To Common Opponent Tendencies."
      gameId="adv-015"
      gameHref="/hub/training/arena/adv-015?level=1&source=player-profiles"
    />
  );
}
