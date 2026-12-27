#!/usr/bin/env node
/**
 * A BUILD FROZEN AT ITS DOWNLOAD GIVES WAY TO THE NEXT MERGE (2026-12-26).
 *
 * Production has one build slot. Vercel's own copy of the code takes about 18 seconds. On
 * December 25 (2:07 AM Central) and December 26 (12:39 PM) it never finished, before any
 * command of ours ran, and held the slot for 26 and 31 minutes until a person cancelled it.
 *
 * Each merge to main runs this once. If a build AHEAD of the merge has been downloading
 * for five minutes, it is cancelled. Nothing is lost: the merge that asked is newer and
 * holds everything the frozen build held, and its own build is already waiting.
 *
 * It never cancels a build that got past its download, a preview, or the newest build;
 * it starts, repeats and approves nothing. An answer it cannot read changes nothing and
 * fails the run (exit 3).
 */
import { pathToFileURL } from 'node:url';

export const DOWNLOAD_LIMIT_MS = 5 * 60_000;
const LOOK_AGAIN_MS = 20_000;
const LOOKS = 24; // eight minutes: long enough for a download that began just now
const PROJECT = 'prj_op66GkZyZcygXQKm76iyycfVFAQx';
const TEAM = 'team_SVD8r7AOPH065G3usBxVvrBc';
const OPEN = new Set(['BUILDING', 'QUEUED', 'INITIALIZING']);

const stateOf = (deployment) => deployment.readyState ?? deployment.state;

/** Open production builds that an even newer open production build already replaces. */
export function replaced(deployments) {
  const open = deployments
    .filter((one) => one.target === 'production' && OPEN.has(stateOf(one)))
    .sort((a, b) => b.created - a.created);
  return open.slice(1);
}

/** When this build began to download, if that is still all it has done. Null: it moved on, or has not started. */
export function downloadingSince(events) {
  const lines = events.map((event) => ({ text: event.text ?? event.payload?.text ?? '', at: event.created ?? event.payload?.date }));
  const start = lines.findIndex((line) => /^Cloning github\.com\//.test(line.text));
  if (start < 0 || !Number.isFinite(lines[start].at)) return null;
  return lines.slice(start + 1).some((line) => line.text.trim()) ? null : lines[start].at;
}

export async function giveWay({ list, events, cancel, now, wait, say }) {
  for (let look = 0; look < LOOKS; look += 1) {
    let downloading = 0;
    for (const build of replaced(await list())) {
      const since = downloadingSince(await events(build.uid));
      if (since === null) continue;
      if (now() - since < DOWNLOAD_LIMIT_MS) {
        downloading += 1;
        continue;
      }
      await cancel(build.uid);
      say(`Cancelled ${build.uid}: its download had not finished after ${Math.round((now() - since) / 60_000)} minutes, and a newer merge is waiting.`);
      return 'cancelled';
    }
    if (!downloading) {
      say('No build ahead of this merge is stuck at its download.');
      return 'clear';
    }
    await wait(LOOK_AGAIN_MS);
  }
  say('A build ahead was still downloading, but never for five minutes in a row.');
  return 'clear';
}

async function vercel(path, method = 'GET') {
  const join = path.includes('?') ? '&' : '?';
  const response = await fetch(`https://api.vercel.com${path}${join}teamId=${TEAM}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.VERCEL_TOKEN}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Vercel answered ${response.status}`);
  return response.json();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    // The merge's own build is registered a few seconds after the push.
    await new Promise((done) => setTimeout(done, 15_000));
    await giveWay({
      list: async () => {
        const { deployments } = await vercel(`/v6/deployments?projectId=${PROJECT}&target=production&limit=20`);
        if (!Array.isArray(deployments)) throw new Error('the list of builds could not be read');
        return deployments;
      },
      events: async (id) => {
        const found = await vercel(`/v3/deployments/${id}/events?builds=1&limit=20`);
        if (!Array.isArray(found)) throw new Error('the build log could not be read');
        return found;
      },
      cancel: (id) => vercel(`/v12/deployments/${id}/cancel`, 'PATCH'),
      now: Date.now,
      wait: (ms) => new Promise((done) => setTimeout(done, ms)),
      say: console.log,
    });
  } catch (error) {
    console.error(`::error::Could not tell, and changed nothing: ${error.message}`);
    process.exit(3);
  }
}
