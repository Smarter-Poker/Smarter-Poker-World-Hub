import { hostImportChoices } from './hostAdImport.mjs';
import { CALENDAR_LIMIT, calendarReviews } from './hostCalendarImport.mjs';

const MAX_FLYER_BYTES = 8 * 1024 * 1024;
const BAD_FILE = 'Choose A JPG Or PNG Flyer Up To 8 MB Or An ICS Calendar Up To 512 KB.';

export async function importHostFile(file, stakesOptions) {
  if (!(file instanceof Blob) || !file.size) return { problem: BAD_FILE };
  if (/\.ics$/i.test(file.name || '')) {
    if (file.size > CALENDAR_LIMIT) return { problem: BAD_FILE };
    return calendarReviews(await file.text(), stakesOptions);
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
