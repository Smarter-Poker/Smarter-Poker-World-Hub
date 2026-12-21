import { supabase } from '../../lib/supabase';

// One broadcast channel per room, even when an event is open in a dialog
// over the social page. Closing that dialog must leave the page subscribed.
const rooms = new Map();
export function listenToLineup(groupId, invalidate, setConnected=()=>{}) {
  let room = rooms.get(groupId);
  if (!room) {
    room = {listeners:new Map(),connected:false};
    rooms.set(groupId,room);
    room.channel = supabase.channel('hg-board-' + groupId)
      .on('broadcast',{event:'changed'},() => room.listeners.forEach((_,fn) => fn()))
      .subscribe(status => {
        room.connected = status === 'SUBSCRIBED';
        room.listeners.forEach((set,fn) => {
          set(room.connected);
          if (room.connected) fn();
        });
      });
  }
  room.listeners.set(invalidate,setConnected);
  setConnected(room.connected);
  return () => {
    room.listeners.delete(invalidate);
    if (!room.listeners.size) {
      rooms.delete(groupId);
      supabase.removeChannel(room.channel);
    }
  };
}

export const lineupConnected = groupId => !!rooms.get(groupId)?.connected;
