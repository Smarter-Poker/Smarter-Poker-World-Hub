import test from 'node:test';
import assert from 'node:assert/strict';
import { alertDates,loadAlertSchedule } from '../src/lib/poker-near-me/alertSchedule.mjs';
import { upcomingAlertMatches } from '../src/lib/poker-near-me/alertWindow.mjs';

const now = Date.parse('2026-12-29T05:30:00Z');
const dates = alertDates(now);
test('Monday night preview loads Tuesday starts at the selected area, independent of the day picker',async()=>{
    assert.deepEqual(dates,['2026-12-28','2026-12-29','2026-12-30']);
    const seen=[];
    const signal = new AbortController().signal;
    const rows=await loadAlertSchedule(41.71,-87.75,50,dates,signal,async (url,options)=>{
        assert.equal(options.signal,signal);
        assert.equal(options.cache,'no-store');
        const params=new URL(url,'https://smarter.poker').searchParams;
        assert.equal(params.get('lat'),'41.71');
        assert.equal(params.get('lng'),'-87.75');
        assert.equal(params.get('radius'),'50');
        assert.equal(params.get('include_groups'),'0');
        const date=params.get('exact_date');
        seen.push(date);
        return {ok:true,json:async()=>({success:true,
            venueMeta:{1:{timezone:'America/Chicago',lat:41.72,lng:-87.75},2:{timezone:'America/Chicago',lat:44,lng:-87}},
            tournaments:[1,2,3].map(id=>({id,venue_id:id,start_time:'10:00AM',event_date:date}))})};
    });
    assert.deepEqual(seen,dates);
    assert.equal(rows.length,3);
    const matches=upcomingAlertMatches(rows,new Map(),now);
    assert.deepEqual(matches.map(m=>[m.id,m.event_date]),[[1,'2026-12-29']]);
});
test('incomplete schedules never become zero matches or partial guest notifications',async()=>{
    for(const page of [{meta:{degraded:true}},{meta:{truncated:true}},{stats:{hasMore:true}}]) {
        await assert.rejects(loadAlertSchedule(41,-87,50,dates,null,async url=>({
            ok:true,json:async()=>({success:true,tournaments:[],...(url.includes('2026-12-29') ? page : {})}),
        })),/Incomplete/);
    }
    let calls=0;
    for (const point of [[null,-87,50],[41,null,50],[41,-87,0],[0,0,50]]) {
        await assert.rejects(loadAlertSchedule(...point,dates,null,()=>calls++),/Invalid alert/);
    }
    assert.equal(calls,0);
});

test('weekly previews cover the exact 168-hour window with bounded requests and no partial results',async()=>{
    const week=alertDates(now,'weekly');
    assert.deepEqual(week,['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03','2027-01-04','2027-01-05']);
    let active=0,peak=0;
    const read=async url=>{
        peak=Math.max(peak,++active);
        await new Promise(resolve=>setImmediate(resolve));
        active--;
        const event_date=new URL(url,'https://smarter.poker').searchParams.get('exact_date');
        return {ok:true,json:async()=>({success:true,venueMeta:{1:{timezone:'America/Chicago',lat:41.72,lng:-87.75}},
            tournaments:['11:30PM','11:31PM'].map((start_time,i)=>({id:i+1,start_time,venue_id:1,event_date}))})};
    };
    const rows=await loadAlertSchedule(41.71,-87.75,50,week,null,read);
    assert.equal(rows.length,18);
    assert.ok(peak<=3);
    const matches=upcomingAlertMatches(rows,new Map(),now,'weekly');
    assert.equal(matches.length,14);
    assert.equal(matches.at(-1).event_date,'2027-01-04');
    assert.equal(matches.at(-1).start_time,'11:30PM');
    assert.equal(upcomingAlertMatches(rows,new Map(),now,'daily').length,2);
    await assert.rejects(loadAlertSchedule(41.71,-87.75,50,week,null,
        url=>url.includes('2027-01-04') ? {ok:false}:read(url)),/unavailable/);
    await assert.rejects(loadAlertSchedule(41.71,-87.75,50,[...week,'2027-01-06'],null,read),/Invalid/);
});
