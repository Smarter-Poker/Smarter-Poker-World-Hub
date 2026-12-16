import DailyTournamentFilterHubPage, { buildDailyTournamentFilterProps } from '../../src/components/seo/DailyTournamentFilterHubPage';

export async function getServerSideProps(ctx) {
  return buildDailyTournamentFilterProps('guaranteed', ctx);
}

export default DailyTournamentFilterHubPage;
