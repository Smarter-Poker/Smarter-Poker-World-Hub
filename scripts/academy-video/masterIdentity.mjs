import { createHash } from 'node:crypto';
import { stat } from 'node:fs/promises';
import path from 'node:path';

// The voice ID is a hash of the spoken words. Timing, on-screen examples
// and the backdrop can all change without changing those words.
export function masterIdentity(item, renderEdition, backdrop, direction, voice) {
  const {topic,index,lang,page,timings,beats} = item;
  return createHash('sha256').update(JSON.stringify({
    topic,index,lang,page,timings,beats,renderEdition,backdrop,direction,voice,
  })).digest('hex');
}

export async function reusableMaster(output, receipt, identity) {
  if (receipt?.identity !== identity || !/^[a-f0-9]{64}\.mp4$/.test(receipt.file) ||
      !Number.isSafeInteger(receipt.size) || receipt.size <= 0) return false;
  const saved = await stat(path.join(output,receipt.file)).catch(() => null);
  return Boolean(saved?.isFile() && saved.size === receipt.size);
}
