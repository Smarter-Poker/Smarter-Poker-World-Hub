import DailyTournamentFilterHubPage, { buildDailyTournamentFilterProps } from '../../src/components/seo/DailyTournamentFilterHubPage';

export async function getServerSideProps(ctx) {
  return buildDailyTournamentFilterProps('seniors', ctx);
}

export default DailyTournamentFilterHubPage;
