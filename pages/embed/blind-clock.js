/**
 * /embed/blind-clock - Zero-rewrite Next.js page alias for /embed/home-game-clock
 * Preserves next.config.js <= 695 Vercel route budget while serving HTTP 200.
 */
export { getServerSideProps, default } from './home-game-clock';
