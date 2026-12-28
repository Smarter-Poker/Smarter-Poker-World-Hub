import test from 'node:test';
import assert from 'node:assert/strict';
import {certificateAchievementLine} from '../src/lib/academy/certificateStats.mjs';
import {academyRewardReceiptText} from '../src/lib/academy/rewardReceipts.mjs';
import {course2RewardText} from '../src/lib/academy/course2Display.mjs';
import {buildAnonymizedSampleHand} from '../src/lib/academy/sessionCoaching.mjs';

test('an unknown score is never advertised as zero and one Diamond stays singular',()=>{
  for(const capstoneScorePct of [null,undefined,' ',false]){
    assert.equal(certificateAchievementLine({capstoneScorePct,academyDiamondsEarned:1}),'1 Academy Diamond earned');
  }
  assert.match(certificateAchievementLine({capstoneScorePct:0}),/^0%/);
});

test('both courses distinguish pending, confirmed and previously credited rewards',()=>{
  for(const text of [academyRewardReceiptText,course2RewardText]){
    const badgeName='Quiz';
    for(const awardReason of ['ledger_reconciled','already_claimed','duplicate','already_awarded']){
      assert.match(text({badgeName,awardReason}),/Already Paid/);
    }
    assert.match(text({badgeName,diamondsAwarded:1}),/1 Diamond\b/);
    assert.match(text({badgeName,diamondsAwarded:5}),/5 Diamonds/);
    const pending=text({badgeName,awardReason:'pending'});
    assert.match(pending,/Pending/);
    assert.doesNotMatch(pending,/Next Pass|Will Be Paid/);
  }
});

test('a losing hand alone cannot prove weak cards, a mistake or an exact seat',()=>{
  const hand={bigBlind:2,actions:[{userId:'hero',stage:'preflop',action:'raise',amount:4}],winners:[{userId:'hero',amount:2}]};
  const replay=buildAnonymizedSampleHand(hand,'hero','loose-entry');
  assert.equal(replay.heroPosition,null);
  assert.match(replay.heroMistakeSummary,/lost 1 big blind over the whole hand/);
  assert.doesNotMatch(replay.heroMistakeSummary,/tighten|mistake|bad|weak/i);
});
