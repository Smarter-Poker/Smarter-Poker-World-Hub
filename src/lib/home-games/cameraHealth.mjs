import {roomScope} from '../roomLive.mjs';

export async function cameraHealth(service) {
  const all=await service.listRooms();
  const rooms=all.filter(({name})=>{
    const [prefix,kind,group,session,...rest]=name.split('.');
    return prefix==='camera'&&kind==='group'&&!rest.length&&roomScope({group})&&roomScope({group:session});
  });
  const tally={cameras:0,pausedOrStarting:0,unavailable:0};
  let next=0;
  async function inspect(){
    while(next<rooms.length){
      const room=rooms[next++];
      try{
        const people=await service.listParticipants(room.name);
        const camera=people.find(p=>p.identity==='camera');
        if(!camera)tally.unavailable++;
        else if(camera.tracks?.some(t=>t.type===1&&!t.muted))tally.cameras++;
        else tally.pausedOrStarting++;
      }catch{tally.unavailable++;}
    }
  }
  await Promise.all(Array.from({length:Math.min(rooms.length,4)},inspect));
  return tally;
}
