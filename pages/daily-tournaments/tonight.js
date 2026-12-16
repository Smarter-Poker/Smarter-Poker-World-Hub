import DailyTournamentFilterHubPage, { buildDailyTournamentFilterProps } from '../../src/components/seo/DailyTournamentFilterHubPage';

export async function getServerSideProps(ctx) {
  return buildDailyTournamentFilterProps('tonight', ctx);
}

export default DailyTournamentFilterHubPage;
