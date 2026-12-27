import { comparisonTable } from './build.mjs';
import pokerbase from '../competitors/pokerbase.mjs';
import pokerBankrollTracker from '../competitors/poker-bankroll-tracker.mjs';
import facts from '../../product/facts/bankroll-tax-tracker.mjs';

export default comparisonTable({
  title: 'Smarter.Poker Vs. Pokerbase Vs. Poker Bankroll Tracker',
  ourName: 'Smarter.Poker',
  competitors: [pokerbase, pokerBankrollTracker],
  rows: [
    ['Pricing', facts.price, 'price'],
    ['Export', 'CSV, JSON, PDF And Tax Packet (Bankroll Pro)', 'export'],
    ['Staking', 'Staking Tracker (Bankroll Pro)', 'staking'],
    ['Devices', 'Web, iPhone, iPad, Android', 'platforms'],
  ],
});
