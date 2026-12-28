import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import AcademySeatView from '../../src/components/training/academy/AcademySeatView';

const root = createRoot(document.querySelector('main'));
window.seatPlayers = async props => {
  flushSync(() => root.render(<AcademySeatView {...props} />));
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const table = document.querySelector('[data-arena-table]');
  if (table?.querySelectorAll('[data-arena-seat]').length !== props.seats.length) throw Error('Arena seat count');
  await Promise.all([...table.querySelectorAll('img')].map(img => img.decode()));
  const room = new Image();
  room.src = getComputedStyle(table).backgroundImage.match(/url\("([^"]+)"\)/)[1];
  await room.decode();
  await document.fonts.ready;
};
