import styles from './VipArt.module.css';

// Artwork bounds in the approved 1536 × 1024 triptych. Only illustrations
// are sampled. Labels, amounts, focus rings and controls remain native.
const regions = {
  pass: [5, 149, 501, 332],
  lounge: [1033, 150, 497, 207],
  spade: [24, 79, 61, 61],
  room: [344, 77, 112, 65],
  diamonds: [22, 756, 222, 139],
  chips: [284, 755, 204, 141],
  table: [540, 228, 131, 111],
  edge: [705, 228, 130, 111],
  training: [863, 233, 130, 107],
  tools: [546, 420, 120, 108],
  rewards: [709, 415, 125, 113],
  month: [861, 416, 133, 112],
  watch: [806, 581, 199, 242],
  monthly: [1082, 429, 85, 78],
  yearly: [1081, 526, 87, 65],
  lifetime: [1068, 625, 112, 51],
};

export default function VipArt({ name, className = '' }) {
  const [x, y, w, h] = regions[name];
  return (
    <span aria-hidden="true" data-vip-art={name} className={styles.art + ' ' + className}
      style={{
        aspectRatio: w + ' / ' + h,
        backgroundSize: (153600 / w) + '% ' + (102400 / h) + '%',
        backgroundPosition: (100 * x / (1536 - w)) + '% ' + (100 * y / (1024 - h)) + '%',
      }} />
  );
}
