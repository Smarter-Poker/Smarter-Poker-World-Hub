import React from 'react';
import SandboxPokerTable from '../../sandbox/SandboxPokerTable';

// The reader, the backup player and the HD camera use the same Arena seats.
// A highlighted group can have several members without implying simultaneous turns.
export default function AcademySeatView({ seats, active = [] }) {
  const button = seats.find(seat => seat === 'BTN' || seat === 'BTN / SB');
  return <SandboxPokerTable readOnly diagramOnly positionsOnly simpleMode
    heroPosition={seats[0]} dealerPosition={button || 'BTN'}
    street="preflop" villains={seats.slice(1).map(position => ({ position }))}
    renderSeatLabel={index => {
      const position = seats[index];
      const selected = active.includes(position);
      return <strong data-position={position} data-active={selected} style={{
        position: 'relative', zIndex: 3, whiteSpace: 'nowrap', padding: '3px 7px',
        font: 'bold 14px/1.1 system-ui', textAlign: 'center', borderRadius: 8,
        color: selected ? '#051322' : '#ffffff',
        background: selected ? '#ffda82' : '#091827',
        border: selected ? '2px solid #fff4d0' : '1px solid #b3c9da',
        boxShadow: selected ? '0 0 14px #efaa42' : '0 4px 10px #0009',
      }}>{position}</strong>;
    }} />;
}
