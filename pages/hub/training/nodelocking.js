import TrainingGameEntry from '../../../src/components/training/TrainingGameEntry';

export default function NodelockingPage() {
  return (
    <TrainingGameEntry
        canonical="/hub/training/nodelocking"
        indexable={true}
      title="Node Locking"
      description="Practice Adjusting To A Player Who Deviates From The Expected Strategy."
      gameId="adv-003"
      gameHref="/hub/training/arena/adv-003?level=1&source=nodelocking"
      allowAutoRedirect
    />
  );
}
