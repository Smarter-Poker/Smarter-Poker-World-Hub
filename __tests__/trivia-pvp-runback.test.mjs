import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { formats,runbackArgs,runbackView,seriesTerms } from '../src/lib/trivia/pvpRunback.mjs';
import {derivePvpSessionProgress} from '../src/components/trivia/pvp/pvpModel.mjs';

const sourceMatchId='171b15a2-1b27-4530-a7c0-f9b10e322aea';
const matchId='591b15a2-1b27-4530-a7c0-f9b10e322aea';
const quote={rulesVersion:'pvp.standard@1',joinsEnabled:true,balance:10,stakes:[{stake:10}]};
const info={sourceMatchId,opponentName:'Kite44',status:'available',canConfirm:true,stake:10};
test('explicit confirmation uses only the quoted, affordable, server-bound game',()=>{
    for(const format of Object.keys(formats)){
        const body=seriesTerms(info,sourceMatchId,quote,format);
        assert.deepEqual(runbackArgs('POST',{...body,p_user_id:matchId,opponentId:matchId}),{
            p_source_match_id:sourceMatchId,p_action:'confirm',p_format:format,p_stake:10,p_rules_version:quote.rulesVersion,
        });
        for(const bad of [{stake:0},{stake:'10'},{stake:11},{format:'constructor'},{rulesVersion:''},{sourceMatchId:null},{action:'status'}])
            assert.equal(runbackArgs('POST',{...body,...bad}),null);
        assert.equal(runbackArgs('GET',body).p_action,'status');
        for(const bad of [{balance:9},{joinsEnabled:false},{stakes:[]}])
            assert.equal(seriesTerms(info,sourceMatchId,{...quote,...bad},format),null);
    }
});
test('reconnect preserves terms, seat privacy and the current leg, even on a previous result',()=>{
    const raw={...info,status:'pending',rulesVersion:quote.rulesVersion,format:'best_of_three',isHorse:true,correct_index:3};
    const view=runbackView(raw);
    assert.equal(view.opponentName,info.opponentName);
    assert(!('isHorse' in view || 'correct_index' in view));
    assert.equal(seriesTerms(view,null,quote,'rematch').format,raw.format);
    assert.equal(seriesTerms({...view,myConfirmed:true},null,quote,'rematch'),null);
    assert.equal(seriesTerms({...view,rulesVersion:'pvp.standard@2'},null,quote,'rematch'),null);
    const next=seriesTerms({...view,status:'complete',nextFormat:raw.format,matchId},null,quote,'rematch');
    assert.equal(next.sourceMatchId,matchId);
    assert.equal(next.format,raw.format);
    assert.throws(()=>runbackView({...raw,status:'paired'}));
});
test('locked sudden death positions never become an actionable local question',()=>{
    const q={id:'a',options:['a','b'],position:1,state:'answered'};
    const waiting=derivePvpSessionProgress([q,{position:2,state:'locked'}]);
    assert.equal(waiting.blocked,true);
    assert.equal(waiting.currentIndex,-1);
    assert.equal(derivePvpSessionProgress([q,{...q,id:'b',position:2,state:'unanswered'}]).currentIndex,1);
    const src=readFileSync('src/components/trivia/pvp/PvpCompetitiveExperience.jsx','utf8');
    assert.match(src,/loaded\.suddenDeath && loaded\.blocked && dto\.match\.opponent\?\.answered >= loaded\.completedCount/);
    assert.match(src,/applied\.complete && !suddenDeath/);
    assert.match(src,/runback: '\/api\/trivia\/pvp\/runback'/);
});

test('every reviewed revision is accounted for and only rejected or uncertain content enters review',()=>{
    const rows=readFileSync('docs/trivia/revision-review-20261217.tsv','utf8').trimEnd().split('\n').slice(1);
    const sql=readFileSync('supabase/migrations/20261217021400_trivia_revision_evidence.sql','utf8');
    const flagged=new Set([...sql.matchAll(/\('([a-f0-9]{64})',/g)].map(m=>m[1]));
    assert.equal(flagged.size,55);
    const ids=new Set();
    const counts={verified:0,review:0,reject:0};
    for(const row of rows){
        const [id,hash,result,category,basis,reference]=row.split('\t');
        assert.match(id,/^[a-f\d-]{36}$/);
        assert.match(hash,/^[a-f\d]{64}$/);
        assert(category && basis && reference);
        assert.equal(ids.has(id),false);
        ids.add(id);
        counts[result]++;
        assert.equal(flagged.has(hash),result!=='verified');
    }
    assert.equal(ids.size,1379);
    assert.deepEqual(counts,{verified:1340,review:28,reject:11});
    assert.equal((sql.match(/Pot from the displayed raise/g)||[]).length,16);
});

test('restore cannot echo a result into its own realtime subscription',()=>{
    const handler=readFileSync('src/lib/trivia/pvpApiHandler.js','utf8');
    assert.match(handler,/action !== 'resume' && dto\?\.state === 'result'\)\) \{\s+const broadcastEntries/);
    const proof=readFileSync('scripts/qualification/triviaLive.mjs','utf8');
    assert.match(proof,/if \(restore\) \{[\s\S]*?data-pvp-runback="available"[\s\S]*?\} else \{[\s\S]*?await join\.first\(\)\.click/);
    assert.match(proof,/assert\.equal\(dto.runback\?\.gameNumber,game\)/);
});
