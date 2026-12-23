import { vipOrPass, vipOrPassSentence } from '../passes.mjs';

export default Object.freeze({
  id: 'poker-dealer-toke-tracker',
  access: 'mixed',
  name: 'Poker Dealer Toke Tracker & Shift Scheduling',
  price: `Free With An Account; Document Scanning With ${vipOrPass('bankroll_pro')}`,
  summary: 'Log Downs And Tokes, See Your Average Per Down And Per Hour, Keep A Shift Calendar, And Print An Annual Summary.',
  answer: `Down Logging, Earnings, The Shift Calendar And The Annual Summary Are Free With An Account. Scanning A Photo Of A Dealer Document Needs ${vipOrPassSentence('bankroll_pro')}.`,
  features: Object.freeze([
    { title: 'Down-By-Down Logging', description: 'Log Each Down With The Game, Table Number And Tokes, Whether It Was Cash Or A Tournament.' },
    { title: 'Average Per Down And Per Hour', description: 'See Total Tokes, Hours Worked, Average Per Down And Your Best Event.' },
    { title: 'Shift Calendar', description: 'Keep Your Own Shifts And Events On One Calendar, Even If You Work In Several Rooms.' },
    { title: 'Annual Tax Summary', description: 'Total Your Tokes For The Year And Print Or Save The Summary As A PDF For Your Tax Preparer.' },
    { title: 'Compare Rooms', description: 'See What You Earned At Each Casino, Club Or Tour Stop.' },
    { title: 'Free For Dealers', description: `Everything Above Is Free With An Account. Only Document Scanning Needs ${vipOrPass('bankroll_pro')}.` },
  ]),
});
