import { hostImportChoices } from './hostAdImport.mjs';
import { CALENDAR_LIMIT, calendarReviews } from './hostCalendarImport.mjs';

const MAX_FLYER_BYTES = 8 * 1024 * 1024;
const TABLE_LIMIT = 512 * 1024;
const TABLE_ROWS = 100;
const BAD_FILE = 'Choose A JPG, PNG Or PDF Flyer Up To 8 MB, Or An ICS Calendar Or CSV List Up To 512 KB.';

// Each known column becomes the same words a host would paste, then passes
// through the same reader. Unknown columns, such as contacts, are ignored.
const columns = [
  [/^(?:game|game type|variant|format)$/, value => value],
  [/^(?:stakes|blinds)$/, value => 'blinds ' + value],
  [/^(?:buy[- ]?in|buy[- ]?in range)$/, value => dollars(value) + ' buy-in'],
  [/^(?:seats|max players)$/, value => value.replace(/\D.*$/, '') + '-max'],
  [/^(?:day|weekday|days)$/, value => 'every ' + value.replace(/^(?:every|each) /i, '').replace(/s$/i, '')],
  [/^(?:time|start|start time)$/, value => value],
  [/^(?:frequency|repeats)$/, value => value],
];
const dollars = value => value.replace(/(?<![\d$.,])(?=\d)/g, '$');

export function tableReviews(rows, stakesOptions) {
  const headers = (rows[0] || []).map(cell => cell.toLowerCase().replace(/[_\s]+/g, ' ').trim());
  const known = headers.map(header => columns.find(([name]) => name.test(header))?.[1]);
  const low = headers.findIndex(header => /^min(?:imum)? buy[- ]?in$/.test(header));
  const high = headers.findIndex(header => /^max(?:imum)? buy[- ]?in$/.test(header));
  if (!known.some(Boolean)) return { problem: 'Name The Columns Game, Stakes, Buy-In, Seats, Day And Time.' };
  if (rows.length - 1 > TABLE_ROWS) return { problem: 'Use A List With Up To 100 Games.' };
  const events = [];
  let skipped = 0;
  for (const row of rows.slice(1)) {
    const parts = row.map((cell, i) => (cell && known[i] ? known[i](cell) : '')).filter(Boolean);
    if (low >= 0 && high >= 0 && row[low] && row[high]) parts.push(dollars(row[low]) + ' to ' + dollars(row[high]) + ' buy-in');
    const review = hostImportChoices(parts.join(', '), stakesOptions);
    if (review.problem) skipped++;
    else events.push({ ...review, label: review.choices.map(choice => choice.label).join(' · ') });
  }
  if (!events.length) return { problem: 'No Clear Games In This List. Check The Game, Stakes, Buy-In, Seats, Day And Time Columns.' };
  return { events, skipped, table: true };
}

export async function importHostFile(file, stakesOptions) {
  if (!(file instanceof Blob) || !file.size) return { problem: BAD_FILE };
  if (/\.ics$/i.test(file.name || '')) {
    if (file.size > CALENDAR_LIMIT) return { problem: BAD_FILE };
    return calendarReviews(await file.text(), stakesOptions);
  }
  if (/\.csv$/i.test(file.name || '')) {
    if (file.size > TABLE_LIMIT) return { problem: BAD_FILE };
    const { delimited } = await import('../../components/home-games/rosterImport.mjs');
    let rows;
    try { rows = delimited((await file.text()).replace(/^\ufeff/, '')); }
    catch { return { problem: 'Check The Quotation Marks In Your List.' }; }
    return tableReviews(rows, stakesOptions);
  }
  if (/\.pdf$/i.test(file.name || '') || file.type === 'application/pdf') {
    if (file.size > MAX_FLYER_BYTES || await file.slice(0, 5).text() !== '%PDF-') return { problem: BAD_FILE };
    const { readPdf } = await import('../docscan/pdfText.mjs');
    const { text } = await readPdf(file);
    return hostImportChoices(text, stakesOptions);
  }
  if (file.size > MAX_FLYER_BYTES || !/^image\/(png|jpeg)$/.test(file.type)) return { problem: BAD_FILE };
  const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const signature = file.type === 'image/jpeg' ? [255,216,255] : [137,80,78,71,13,10,26,10];
  if (!signature.every((byte, i) => header[i] === byte)) return { problem: BAD_FILE };

  // Use the same locally hosted English worker and model as the receipt
  // scanner. Feed only decoded pixels to OCR. Never accept a remote image URL.
  const { decodeToImageData } = await import('../docscan/imageSource.js');
  const pixels = await decodeToImageData(file, 2000);
  const canvas = document.createElement('canvas');
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  try {
    canvas.getContext('2d').putImageData(pixels, 0, 0);
    const { readText } = await import('../docscan/ocr.mjs');
    const { text } = await readText(canvas);
    return hostImportChoices(text, stakesOptions);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
