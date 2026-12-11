import { useEffect, useRef } from 'react';

// Measure at the learner’s actual font settings. Never shrink below the
// stylesheet's accessible base. Dense pages keep their natural scroll height.
export default function useReaderTextFit(page, fontPreference, comfort) {
  const screenRef = useRef(null);
  useEffect(() => {
    const screen = screenRef.current;
    if (!screen) return undefined;
    screen.style.removeProperty('--reader-fit-extra');
    if (page?.kind !== 'teaching' || screen.querySelector('figure, dl')) return undefined;

    const reader = screen.parentElement;
    const pager = screen.nextElementSibling;
    let frame;
    let active = true;
    function fit() {
      if (!active || !pager) return;
      const bounds = getComputedStyle(screen);
      // The page voice bar sits above the page and takes its share of the screen.
      const voice = screen.previousElementSibling;
      const available = parseFloat(getComputedStyle(reader).minBlockSize) - pager.offsetHeight - (voice ? voice.offsetHeight : 0);
      if (!Number.isFinite(available) || available <= 0) return;
      // The room held for an activity that is still loading is not content:
      // the text is sized as it was before that room was kept.
      const children = Array.from(screen.children).filter(child => !child.hasAttribute('data-activity-hold'));
      const chrome = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth']
        .reduce((sum, prop) => sum + parseFloat(bounds[prop]), 0) +
        (children.length - 1) * parseFloat(bounds.rowGap);
      const occupied = () => chrome + children.reduce((sum, child) => sum + child.getBoundingClientRect().height, 0);
      let low = 0;
      let high = parseFloat(getComputedStyle(document.documentElement).fontSize) * 3;
      screen.style.setProperty('--reader-fit-extra', '0px');
      if (occupied() >= available) return;
      for (let pass = 0; pass < 7; pass++) {
        const mid = (low + high) / 2;
        screen.style.setProperty('--reader-fit-extra', mid + 'px');
        if (occupied() <= available - 2) low = mid;
        else high = mid;
      }
      screen.style.setProperty('--reader-fit-extra', low + 'px');
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    }
    schedule();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    observer?.observe(pager);
    window.addEventListener('resize', schedule);
    document.fonts?.ready.then(() => { if (active) schedule(); });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [page, fontPreference, comfort]);
  return screenRef;
}
