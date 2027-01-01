/**
 * /embed/charity-thermometer - Zero-rewrite Next.js page alias for /embed/charity-calculator
 * Preserves next.config.js <= 695 Vercel route budget while serving HTTP 200.
 */
export { getServerSideProps, default } from './charity-calculator';
