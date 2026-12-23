/**
 * Embeddable Earn Diamonds feed. Club promotions frames this page so the
 * Micro Tasks tab uses the same panel and API as /hub/smarter-rewards.
 */
import Head from 'next/head';
import OfferwallEarnPanel from '../../src/components/diamond-store/OfferwallEarnPanel';

export default function EarnDiamondsEmbedPage() {
  return (
    <>
      <Head>
        <title>Earn Diamonds</title>
        <meta name="robots" content="noindex" />
      </Head>
      <main style={{ minHeight: '100vh', background: '#06101f', color: '#f4f8ff', padding: 16 }}>
        <h1 style={{ marginTop: 0 }}>Earn Diamonds</h1>
        <OfferwallEarnPanel />
      </main>
    </>
  );
}
