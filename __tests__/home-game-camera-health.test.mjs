import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraHealth} from '../src/lib/home-games/cameraHealth.mjs';

test('camera health counts only valid home cameras and discloses no viewer identity',async()=>{
  const group='55555555-1111-2222-3333-123456789abc';
  const calls=[];
  const prefix='camera.group.'+group+'.';
  const rooms=[0,1,2,3].map(i=>prefix+group.slice(0,-1)+i);
  const service={
    listRooms:async()=>[...rooms,'unrelated',prefix+'invalid',prefix+group+'.extra','camera.venue.1.'+group].map(name=>({name})),
    listParticipants:async name=>{
      calls.push(name);
      const i=rooms.indexOf(name);
      if(i===2)throw new Error('Disconnected');
      return [{identity:i===3?'viewer':'camera',tracks:[{type:1,muted:i===1}]}];
    }
  };
  assert.deepEqual(await cameraHealth(service),{cameras:1,pausedOrStarting:1,unavailable:2});
  assert.deepEqual(calls,rooms);
});
