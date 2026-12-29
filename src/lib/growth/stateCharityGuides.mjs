/**
 * 50-State + DC Educational Charitable & Social Poker Organizer Guides
 * ============================================================================
 * Browser-safe reference module (zero node:* imports, Title Case, zero em-dashes).
 * Provides educational non-legal-advice summaries, official state agency URLs,
 * and recommended calculator prize mode ('cash_split' vs 'prize_in_kind') for
 * nonprofit 501(c)(3), VFW, Rotary, Booster, and corporate charity poker nights.
 */

export const CHARITY_COMPLIANCE_DISCLAIMER =
  'Educational Organizer Summary Only, Not Legal Or Tax Advice. Always Confirm Current Local Permit Thresholds, Eligible 501(c)(3) Status, And Prize Caps Directly With Your State Charitable Gaming Agency Or Qualified Counsel Before Accepting Entry Donations.';

const RAW_STATES = [
  ['AL', 'alabama', 'Alabama', 'prize_in_kind', 'Alabama Office Of The Attorney General', 'https://www.alabamaag.gov/', 'Nonprofit Fundraisers Commonly Use Donated Sponsors And Prize-In-Kind Formats; Review Local County Constitutional Rules Before Hosting.'],
  ['AK', 'alaska', 'Alaska', 'cash_split', 'Alaska Department Of Revenue Charitable Gaming', 'https://tax.alaska.gov/programs/programs/index.aspx?54160', 'Qualified Nonprofits Apply Through Alaska Charitable Gaming Permits With Annual Gross Receipt Reporting.'],
  ['AZ', 'arizona', 'Arizona', 'prize_in_kind', 'Arizona Department Of Gaming', 'https://gaming.az.gov/', 'Arizona Permits Regulated Social And Charitable Formats Under Specific Statutory Conditions; Many Nonprofits Prefer Donated Sponsor Prizes.'],
  ['AR', 'arkansas', 'Arkansas', 'prize_in_kind', 'Arkansas Department Of Finance And Administration', 'https://www.dfa.arkansas.gov/', 'Arkansas Restricts Charitable Gaming Formats; Nonprofits Frequently Use Free-Entry Sponsor Donor Nights With Donated Prizes.'],
  ['CA', 'california', 'California', 'prize_in_kind', 'California Office Of The Attorney General Bureau Of Gambling Control', 'https://oag.ca.gov/gambling/charitable', 'Eligible Nonprofits Register Annual Charity Poker Fundraiser Nights Under California Business And Professions Code Rules, Using Non-Cash Prizes Only.'],
  ['CO', 'colorado', 'Colorado', 'cash_split', 'Colorado Secretary Of State Bingo And Raffles', 'https://www.sos.state.co.us/pubs/bingo_raffles/bingoHome.html', 'Qualified Colorado Nonprofits Hold Charitable Gaming Licenses After Meeting Continuous Existence Requirements.'],
  ['CT', 'connecticut', 'Connecticut', 'prize_in_kind', 'Connecticut Department Of Consumer Protection Gaming Division', 'https://portal.ct.gov/dcp', 'Check Current Connecticut Charitable Games Permit Rules And Prize Merchandise Limits Before Scheduling Your Event.'],
  ['DE', 'delaware', 'Delaware', 'cash_split', 'Delaware Board Of Charitable Gaming', 'https://dpr.delaware.gov/boards/gaming/', 'Qualified Charitable Organizations Obtain Event Permits Through The Delaware Board Of Charitable Gaming.'],
  ['DC', 'district-of-columbia', 'District Of Columbia', 'cash_split', 'DC Office Of Lottery And Gaming Charitable Games', 'https://dclottery.com/', 'Nonprofits Apply For Monte Carlo Night And Charitable Gaming Licenses Through The DC Office Of Lottery And Gaming.'],
  ['FL', 'florida', 'Florida', 'prize_in_kind', 'Florida Department Of Agriculture And Consumer Services', 'https://www.fdacs.gov/', 'Florida Allows Penny-Ante Social Games And Specific Nonprofit Raffle/Donor Formats; Donated Prize-In-Kind Sponsorships Are Widely Used.'],
  ['GA', 'georgia', 'Georgia', 'prize_in_kind', 'Georgia Secretary Of State Charities Division', 'https://sos.ga.gov/', 'Georgia Nonprofits Typically Pair Free-Participation Entertainment Tables With County-Permitted Raffles And Table Sponsorships.'],
  ['HI', 'hawaii', 'Hawaii', 'prize_in_kind', 'Hawaii Department Of The Attorney General Tax And Charities Division', 'https://ag.hawaii.gov/tax/', 'Hawaii Strictly Prohibits Gambling; Events Must Operate With Zero Entry Consideration And Purely Voluntary Sponsor Support.'],
  ['ID', 'idaho', 'Idaho', 'prize_in_kind', 'Idaho Lottery Charitable Gaming Enforcement', 'https://www.idaholottery.com/charitable-gaming', 'Idaho Permits Qualified Nonprofit Raffles And Duck Races; Charity Poker Nights Typically Use No-Purchase-Necessary Donated Prizes.'],
  ['IL', 'illinois', 'Illinois', 'cash_split', 'Illinois Department Of Revenue Charitable Games', 'https://tax.illinois.gov/businesses/charitablegames.html', 'Illinois Issues Charitable Games Licenses To Qualified 501(c)(3), Fraternal, And Veterans Organizations Up To Four Events Per Year.'],
  ['IN', 'indiana', 'Indiana', 'cash_split', 'Indiana Gaming Commission Charity Gaming Division', 'https://www.in.gov/igc/charity-gaming/', 'Qualified Indiana Nonprofits License Festival And Casino Game Nights Through The IGC Charity Gaming Division.'],
  ['IA', 'iowa', 'Iowa', 'prize_in_kind', 'Iowa Department Of Inspections, Appeals, And Licensing Social And Charitable Gambling', 'https://dial.iowa.gov/', 'Qualified Organizations License Social And Charitable Game Nights Subject To Statutory Entry And Prize Limits.'],
  ['KS', 'kansas', 'Kansas', 'prize_in_kind', 'Kansas Department Of Revenue Charitable Gaming', 'https://www.ksrevenue.gov/', 'Kansas Licenses Nonprofit Bingo And Raffles; Check Current Rules Before Combining Card Tables With Raffle Drawings.'],
  ['KY', 'kentucky', 'Kentucky', 'cash_split', 'Kentucky Department Of Charitable Gaming', 'https://dcg.ky.gov/', 'Licensed Kentucky Nonprofits May Conduct Special Limited Charity Fundraising Game Events Under DCG Permits.'],
  ['LA', 'louisiana', 'Louisiana', 'cash_split', 'Louisiana Office Of Charitable Gaming', 'https://ocg.louisiana.gov/', 'Qualified Louisiana Nonprofits Obtain Charitable Gaming Permits Through The Office Of Charitable Gaming.'],
  ['ME', 'maine', 'Maine', 'cash_split', 'Maine Gambling Control Unit Charitable Gaming', 'https://www.maine.gov/dps/gcu/', 'Eligible Maine Nonprofits Register Tournament Games Of Chance Through The Maine Gambling Control Unit.'],
  ['MD', 'maryland', 'Maryland', 'cash_split', 'Maryland Lottery And Gaming Control Agency', 'https://www.mdgaming.com/', 'Charitable Casino And Card Night Permits In Maryland Are Regulated At The County Level; Verify Your County Sheriff Or Permit Office Rules.'],
  ['MA', 'massachusetts', 'Massachusetts', 'cash_split', 'Massachusetts State Lottery Commission Charitable Gaming', 'https://www.masslottery.com/', 'Qualified Nonprofits Obtain Bazaar / Casino Night Permits Through Their Local Municipality And State Lottery Commission.'],
  ['MI', 'michigan', 'Michigan', 'cash_split', 'Michigan Gaming Control Board Millionaire Party', 'https://www.michigan.gov/mgcb/millionaire-party', 'Michigan Millionaire Party Licenses Allow Qualified Charities To Run Regulated Texas Holdem Fundraising Events.'],
  ['MN', 'minnesota', 'Minnesota', 'prize_in_kind', 'Minnesota Gambling Control Board', 'https://mn.gov/gcb/', 'Minnesota Regulates Lawful Charitable Gambling And Specific Tournament Caps; Confirm Exempt Permit Rules Before Hosting.'],
  ['MS', 'mississippi', 'Mississippi', 'prize_in_kind', 'Mississippi Secretary Of State Charities Division', 'https://www.sos.ms.gov/charities', 'Mississippi Nonprofits Commonly Structure Gala Casino Nights Around Table Sponsorships And Donated Raffle Prizes.'],
  ['MO', 'missouri', 'Missouri', 'prize_in_kind', 'Missouri Gaming Commission Charitable Games', 'https://www.mgc.dps.mo.gov/', 'Missouri Permits Licensed Bingo And Constitutional Nonprofit Raffles; Pair Entertainment Poker Tables With Donated Prizes.'],
  ['MT', 'montana', 'Montana', 'cash_split', 'Montana Department Of Justice Gambling Control Division', 'https://dojmt.gov/gaming/', 'Montana Regulates Live Card Room And Nonprofit Raffles/Casino Nights Under Specific Statutory Thresholds.'],
  ['NE', 'nebraska', 'Nebraska', 'prize_in_kind', 'Nebraska Department Of Revenue Charitable Gaming Division', 'https://revenue.nebraska.gov/gaming', 'Nebraska Licenses Nonprofit Lottery/Raffle Formats; Check Permit Rules Before Running Fundraising Card Tables.'],
  ['NV', 'nevada', 'Nevada', 'cash_split', 'Nevada Gaming Control Board Charitable Lotteries And Games', 'https://gaming.nv.gov/', 'Qualified Nevada Nonprofits Register Charitable Poker Tournaments And Lotteries Directly With The Nevada Gaming Control Board.'],
  ['NH', 'new-hampshire', 'New Hampshire', 'cash_split', 'New Hampshire Lottery Commission Investigation And Compliance', 'https://www.nhlottery.com/', 'New Hampshire Has An Established Charitable Poker And Games Of Chance Licensing Framework For Registered Charities.'],
  ['NJ', 'new-jersey', 'New Jersey', 'prize_in_kind', 'New Jersey Legalized Games Of Chance Control Commission', 'https://www.njconsumeraffairs.gov/lgccc', 'Registered Nonprofits Obtain Municipal And LGCCC Permits For Casino Night Events Using Merchandise/Non-Cash Prizes.'],
  ['NM', 'new-mexico', 'New Mexico', 'cash_split', 'New Mexico Gaming Control Board Bingo And Raffle', 'https://www.nmgcb.org/', 'Qualified New Mexico Organizations Apply For Games Of Chance Permits Through The New Mexico Gaming Control Board.'],
  ['NY', 'new-york', 'New York', 'prize_in_kind', 'New York State Gaming Commission Division Of Charitable Gaming', 'https://www.gaming.ny.gov/charitablegaming/', 'Authorized Organizations Register Bell Jar, Raffle, And Casino Night Games Of Chance Using Non-Cash Merchandise Prizes.'],
  ['NC', 'north-carolina', 'North Carolina', 'prize_in_kind', 'North Carolina Department Of Public Safety Alcohol Law Enforcement', 'https://www.ncdps.gov/', 'North Carolina Strictly Regulates Game Nights; Nonprofits Apply For Permitted Game Night Approvals In Eligible Regions With Non-Cash Prizes.'],
  ['ND', 'north-dakota', 'North Dakota', 'cash_split', 'North Dakota Office Of Attorney General Gaming Division', 'https://attorneygeneral.nd.gov/licensing-and-gaming/', 'North Dakota Authorizes Licensed Public-Spirited Organizations To Conduct Regulated Charity Poker Tournaments.'],
  ['OH', 'ohio', 'Ohio', 'cash_split', 'Ohio Attorney General Charitable Law Section', 'https://www.ohioattorneygeneral.gov/Business/Services-for-Charities', 'Qualified 501(c)(3) Charities Conduct Regulated Festival And Charity Card Games Under Ohio Revised Code Chapter 2915 Rules.'],
  ['OK', 'oklahoma', 'Oklahoma', 'prize_in_kind', 'Oklahoma Office Of The Attorney General', 'https://www.oag.ok.gov/', 'Oklahoma Nonprofits Typically Use Sponsor-Backed Gala Formats And Qualified Raffles With Donated Prizes.'],
  ['OR', 'oregon', 'Oregon', 'cash_split', 'Oregon Department Of Justice Charitable Activities', 'https://www.doj.state.or.us/charitable-activities/', 'Oregon Permits Qualified Nonprofit Monte Carlo / Casino Night Fundraisers Registered With The Oregon DOJ.'],
  ['PA', 'pennsylvania', 'Pennsylvania', 'cash_split', 'Pennsylvania Department Of Revenue Small Games Of Chance', 'https://www.revenue.pa.gov/TaxTypes/SGOC/Pages/default.aspx', 'Eligible Organizations Obtain County Treasurer Small Games Of Chance Licenses And Special Raffle Permits.'],
  ['RI', 'rhode-island', 'Rhode Island', 'cash_split', 'Rhode Island State Police Charitable Gaming Unit', 'https://risp.ri.gov/charitable-gaming', 'Qualified Civic, Fraternal, And Nonprofit Groups Apply Through The Rhode Island State Police Charitable Gaming Unit.'],
  ['SC', 'south-carolina', 'South Carolina', 'prize_in_kind', 'South Carolina Secretary Of State Public Charities', 'https://sos.sc.gov/', 'South Carolina Restricts Card Gambling; Nonprofits Use Permitted Nonprofit Raffles And Free-Play Sponsor Galas.'],
  ['SD', 'south-dakota', 'South Dakota', 'prize_in_kind', 'South Dakota Secretary Of State', 'https://sdsos.gov/', 'South Dakota Nonprofits Commonly Use Local Notice Raffles And Donated Merchandise Sponsor Packages.'],
  ['TN', 'tennessee', 'Tennessee', 'prize_in_kind', 'Tennessee Secretary Of State Division Of Charitable Solicitations And Gaming', 'https://sos.tn.gov/charitable', 'Tennessee Requires Annual Legislative Approval For Nonprofit Raffles/Annual Events; Use Zero-Entry Sponsor Entertainment Formats Otherwise.'],
  ['TX', 'texas', 'Texas', 'prize_in_kind', 'Texas Office Of The Attorney General Charitable Trusts', 'https://www.texasattorneygeneral.gov/charitable-trusts', 'Texas Nonprofits Commonly Run Free-Play Sponsor Casino Galas And Charitable Raffle Act Drawings With Non-Cash Donated Prizes.'],
  ['UT', 'utah', 'Utah', 'prize_in_kind', 'Utah Division Of Consumer Protection Charities', 'https://dcp.utah.gov/', 'Utah Prohibits Gambling Consideration; Events Must Be Purely Free-To-Play Social Entertainment With Zero Entry Requirement.'],
  ['VT', 'vermont', 'Vermont', 'cash_split', 'Vermont Office Of The Attorney General', 'https://ago.vermont.gov/', 'Qualified Vermont Nonprofits May Host Regulated Casino Nights Subject To Annual Frequency And Reporting Rules.'],
  ['VA', 'virginia', 'Virginia', 'cash_split', 'Virginia Department Of Agriculture And Consumer Services Charitable Gaming', 'https://www.vdacs.virginia.gov/food-charitable-gaming.shtml', 'Qualified Organizations Register Texas Holdem And Charitable Gaming Permits Under VDACS Regulations.'],
  ['WA', 'washington', 'Washington', 'cash_split', 'Washington State Gambling Commission Nonprofit Organizations', 'https://wsgc.wa.gov/', 'Charitable And Nonprofit Organizations Obtain Nightly Card/Fundraising Event Approvals From The Washington State Gambling Commission.'],
  ['WV', 'west-virginia', 'West Virginia', 'cash_split', 'West Virginia Tax Division Charitable Bingo And Raffles', 'https://tax.wv.gov/', 'Qualified Nonprofits Register Fundraising Events And Raffles With The West Virginia Tax Division.'],
  ['WI', 'wisconsin', 'Wisconsin', 'prize_in_kind', 'Wisconsin Department Of Administration Division Of Gaming', 'https://doa.wi.gov/Pages/AboutDOA/Division-of-Gaming.aspx', 'Wisconsin Licenses Nonprofit Raffles; Entertainment Poker Nights Commonly Award Donated Sponsor Prizes Without Entry Wagers.'],
  ['WY', 'wyoming', 'Wyoming', 'cash_split', 'Wyoming Gaming Commission Charitable Gaming', 'https://gaming.wyo.gov/', 'Bona Fide Charitable And Nonprofit Organizations Register Pull-Tabs, Raffles, And Calcutta/Card Fundraisers Under Wyoming Rules.'],
];

export const STATE_CHARITY_GUIDES = Object.freeze(
  RAW_STATES.map(([code, slug, name, recommendedPrizeMode, agencyName, agencyUrl, summary]) =>
    Object.freeze({
      code,
      slug,
      name,
      recommendedPrizeMode,
      agencyName,
      agencyUrl,
      summary,
      organizerChecklist: Object.freeze([
        `Verify Current ${name} Nonprofit Permit Lead Times With ${agencyName}.`,
        recommendedPrizeMode === 'prize_in_kind'
          ? 'Select Non-Cash Donated Prize & Raffle Mode In The Calculator So 100% Of Table Sponsorships And Donations Stay Compliant.'
          : 'Confirm Statutory Prize Pool Percentage Caps And Eligible Equipment/Dealer Vendor Rules Before Printing Flyers.',
        'Sell Branded Table Sponsorships ($250 To $500 Per Table) So 100% Of Overhead Is Covered Before Cards Are In The Air.',
        'Cap The Blind Structure At 3.5 Hours Using 20-Minute Levels And Print Folded QR Table-Tents For Instant Donor Check-In.',
      ]),
    })
  )
);

const BY_KEY = new Map();
for (const g of STATE_CHARITY_GUIDES) {
  BY_KEY.set(g.code.toLowerCase(), g);
  BY_KEY.set(g.slug.toLowerCase(), g);
  BY_KEY.set(g.name.toLowerCase(), g);
}

export function getStateCharityGuide(codeOrSlug) {
  const k = String(codeOrSlug || '').trim().toLowerCase();
  return BY_KEY.get(k) || null;
}

export function renderSingleStateCharityGuideMarkdown(codeOrSlug) {
  const g = getStateCharityGuide(codeOrSlug);
  if (!g) return null;
  const modeLabel =
    g.recommendedPrizeMode === 'prize_in_kind'
      ? 'Non-Cash Donated Prize & Raffle Mode'
      : 'Cash Prize Split Mode';
  const lines = [
    `# ${g.name} (${g.code}) Charity Poker Fundraiser Organizer Guide`,
    '',
    `Canonical URL: https://smarter.poker/guides/charity-poker-by-state/${g.slug}`,
    'All 51 Jurisdictions Hub: https://smarter.poker/guides/charity-poker-by-state',
    `Interactive ${g.name} Fundraiser Calculator: https://smarter.poker/start/charity-poker?state=${g.code}`,
    '',
    `> ${CHARITY_COMPLIANCE_DISCLAIMER}`,
    '',
    `## ${g.name} Charitable Gaming Overview`,
    `- **State Code**: ${g.code}`,
    `- **Official State Agency**: [${g.agencyName}](${g.agencyUrl})`,
    `- **Recommended Fundraiser Calculator Mode**: ${modeLabel} (\`${g.recommendedPrizeMode}\`)`,
    `- **Summary**: ${g.summary}`,
    '',
    `## ${g.name} Nonprofit Organizer Checklist`,
    ...g.organizerChecklist.map((step, idx) => `${idx + 1}. ${step}`),
    '',
    `## Pre-Configured 3.5-Hour ${g.name} Charity Tournament Setup`,
    `- Launch Interactive ${g.name} Calculator, TV Blind Clock & Public Sponsor Page: https://smarter.poker/start/charity-poker?state=${g.code}`,
    '- 3.5-Hour Blind Structure & Chip Distribution Template: https://smarter.poker/templates/charity-poker-blind-structure',
    '- Embed Zero-Cookie Charity Calculator On Your Nonprofit Site: https://smarter.poker/embed/charity-calculator',
    '',
  ];
  return lines.join('\n');
}

export function renderStateCharityGuidesMarkdown() {
  const lines = [
    '# 50-State + DC Charity Poker Fundraiser Organizer Guide',
    '',
    'Canonical URL: https://smarter.poker/guides/charity-poker-by-state',
    'Interactive Fundraiser Calculator: https://smarter.poker/start/charity-poker',
    '',
    `> ${CHARITY_COMPLIANCE_DISCLAIMER}`,
    '',
    '## Jurisdictions (50 States + District Of Columbia)',
    '',
  ];

  for (const g of STATE_CHARITY_GUIDES) {
    const modeLabel =
      g.recommendedPrizeMode === 'prize_in_kind'
        ? 'Non-Cash Donated Prize & Raffle Mode'
        : 'Cash Prize Split Mode';
    lines.push(`### ${g.name} (${g.code})`);
    lines.push(`- Official Agency: [${g.agencyName}](${g.agencyUrl})`);
    lines.push(`- Recommended Calculator Mode: ${modeLabel}`);
    lines.push(`- Summary: ${g.summary}`);
    lines.push(`- Launch Pre-Configured Planner: https://smarter.poker/start/charity-poker?state=${g.code}`);
    lines.push('');
  }

  return lines.join('\n');
}
