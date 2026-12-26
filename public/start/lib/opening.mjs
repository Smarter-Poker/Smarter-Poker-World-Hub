/**
 * THE SPADE BOOM IS FIRST (Dan, 2026-12-25; CLAUDE.md 10.73), for the Reddit
 * pages, which load no React. Same film, sound, length and records as
 * src/world/components/CinematicIntro.tsx, so the World Hub never plays it a
 * second time. Resolves when the opening is over; never throws, never blocks.
 */
import { browserFirstSignInOpeningDue, browserRecordFirstSignInOpening } from './firstSignInOpening.mjs';

const LENGTH_MS = 3200;
const matches = (query) => { try { return window.matchMedia(query).matches; } catch { return false; } };

export async function playFirstOpening(userId, { honorSignInFlag = false } = {}) {
  let cover = null;
  let sound = null;
  try {
    if (!browserFirstSignInOpeningDue(userId, { honorSignInFlag })) return;
    if (matches('(prefers-reduced-motion: reduce)')) return;
    cover = document.createElement('div');
    cover.setAttribute('aria-hidden', 'true');
    cover.dataset.testid = 'spade-boom';
    cover.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#020306;display:grid;place-items:center';
    const film = document.createElement('video');
    film.muted = true;
    film.playsInline = true;
    film.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain';
    film.src = matches('(orientation: portrait)') ? '/intro/vortex-tall.mp4' : '/intro/vortex-wide.mp4';
    cover.append(film);
    document.body.append(cover);
    try {
      sound = new Audio('/audio/main-intro.mp3');
      sound.volume = 0.85;
      sound.play()?.catch(() => {});
    } catch { /* the film plays without it */ }
    await new Promise((resolve) => {
      setTimeout(resolve, LENGTH_MS);
      film.addEventListener('ended', resolve);
      film.addEventListener('error', resolve);
      film.play()?.catch(resolve);
    });
  } catch { /* presentation never blocks a signup */ } finally {
    browserRecordFirstSignInOpening(userId);
    sound?.pause?.();
    cover?.remove();
  }
}
