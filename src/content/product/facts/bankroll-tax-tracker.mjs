import { vipOrPass, vipOrPassSentence } from '../passes.mjs';

export default Object.freeze({
  id: 'bankroll-tax-tracker',
  access: 'mixed',
  name: 'Poker Bankroll & Form W-2G Tax Ledger',
  price: `Free Logging; Pro Tools With ${vipOrPass('bankroll_pro')}`,
  summary: 'Session Logging, Results And A Profit Graph, Plus Receipt Scanning, A W-2G Vault, Tax Reports And CSV, JSON Or PDF Exports With Bankroll Pro.',
  answer: `Session Logging, Win-Loss Tracking And The Profit Graph Are Free. Trips, Staking, Receipt Scanning, Tax Reports, Exports And Leak Analysis Are Included With ${vipOrPassSentence('bankroll_pro')}.`,
});
