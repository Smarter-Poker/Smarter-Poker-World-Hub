/**
 * WHAT AN ORDINARY (MONTHLY OR YEARLY) VIP GETS EACH MONTH IN CLUB ARENA.
 *
 * World Hub only prints these numbers; Club Arena's database enforces them.
 * The one place they are written there is the function
 * public.fn_vip_monthly_allowances() (Club Arena migration
 * 20261223044912_vip_monthly_allowances_have_one_server_source). This file is
 * World Hub's copy, and the only place in this repository that may hold them:
 * __tests__/vip-monthly-allowances-one-copy.law.test.mjs fails when any page
 * or data file writes one of them as a number again.
 *
 * Owner ruling, December 22, 2026: 500 rabbit hunts, 500 throwables and 200
 * time banks a month (200 uses of 20 seconds, so 4,000 seconds). Before it the
 * store said 100 rabbit hunts and 120 seconds, typed into three sentences.
 *
 * To change an allowance: change the Club Arena database function and its
 * client copy first, then this object. Nothing else here.
 */
export const VIP_MONTHLY_ALLOWANCES = Object.freeze({
  rabbitHunts: 500,
  timeBanks: 200,
  timeBankSecondsPerUse: 20,
  throwables: 500,
});

/** The time bank allowance in seconds, as Club Arena's database meters it. */
export const VIP_MONTHLY_TIME_BANK_SECONDS =
  VIP_MONTHLY_ALLOWANCES.timeBanks * VIP_MONTHLY_ALLOWANCES.timeBankSecondsPerUse;

/**
 * The store FAQ's "are there caps?" answer. It is built here, not in the page,
 * so the page only passes a finished string through: building it at the page's
 * load time broke every test that evaluates the page with its imports stubbed.
 */
export const VIP_MONTHLY_CEILINGS_ANSWER = `Monthly And Yearly VIP Carry Three Honest Monthly Ceilings: ${VIP_MONTHLY_ALLOWANCES.rabbitHunts} Free Rabbit Hunts, ${VIP_MONTHLY_ALLOWANCES.throwables} Free Throwables, And ${VIP_MONTHLY_ALLOWANCES.timeBanks} Free Time Banks. Past Those You Pay The Normal Diamond Price. Lifetime VIP Makes Those Three Digital Gameplay Benefits Unlimited, While Every Time Bank Remains A Standard 20-Second Activation With No More Than Two Per Street.`;
