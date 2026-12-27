import React from 'react';
import Round2PublicPage from '../../src/components/seo/Round2PublicPage';
import facts from '../../src/content/product/facts/club-commander.mjs';

const ROWS = [
  ['Waitlist', 'Club Commander Keeps One Live List Players Can Join From A Phone.', 'A Spreadsheet Or Group Chat Needs Someone To Edit The List And Tell Every Player.'],
  ['Seat Alert', 'The Floor Can Text A Player When A Seat Opens.', 'A Chat Thread Relies On Someone Seeing The Message In Time.'],
  ['Tournament Clock', 'A Browser Clock Can Drive A TV Display.', 'A Spreadsheet Does Not Run Levels Or Breaks.'],
  ['Price', facts.answer, 'A Spreadsheet And A Group Chat Have No Software Fee. They Also Have No Shared Live List.'],
];

export default function SpreadsheetsComparisonPage() {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'Club Commander Vs Spreadsheets And Group Chats',
    url: 'https://smarter.poker/club-commander/vs-spreadsheets-and-group-chats',
  };
  return (
    <Round2PublicPage
      title="Club Commander Vs Spreadsheets And Group Chats"
      description="Compare Club Commander With Spreadsheets And Group Chats For Poker Room Waitlists, Seat Alerts And Tournament Clocks. Facts Only, From The Product Itself."
      canonical="/club-commander/vs-spreadsheets-and-group-chats"
      heading="Club Commander Vs Spreadsheets And Group Chats"
      intro="This Page Compares Club Commander With The Tools Many Rooms Already Use: A Spreadsheet And A Group Chat. It Makes No Claim About Other Software Brands."
      schema={schema}
      primaryHref="/hub/commander"
      primaryLabel="Add Your Club"
      secondaryHref="/club-commander/pricing-faq"
      secondaryLabel="Read Pricing FAQ"
    >
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th align="left">Job</th>
            <th align="left">Club Commander</th>
            <th align="left">Spreadsheets And Group Chats</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([job, commander, other]) => (
            <tr key={job}>
              <td style={{ padding: '10px 8px', borderTop: '1px solid #234' }}>{job}</td>
              <td style={{ padding: '10px 8px', borderTop: '1px solid #234' }}>{commander}</td>
              <td style={{ padding: '10px 8px', borderTop: '1px solid #234' }}>{other}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Round2PublicPage>
  );
}
