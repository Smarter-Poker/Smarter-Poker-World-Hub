import { useEffect, useRef } from 'react';

const FOCUSABLE = 'button:not([disabled]), a[href], textarea:not([disabled])';

/** For every sheet on the earn page. */
export default function useSheetFocus(onClose) {
  const sheetRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Remember what opened it, keep Tab inside, close on Escape, and go back on close.
  useEffect(() => {
    const trigger = document.activeElement;
    const sheet = sheetRef.current;
    sheet?.focus();
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !sheet) return;
      const nodes = sheet.querySelectorAll(FOCUSABLE);
      const edge = event.shiftKey ? nodes[0] : nodes[nodes.length - 1];
      const outside = !sheet.contains(document.activeElement);
      if (outside || document.activeElement === edge || (event.shiftKey && document.activeElement === sheet)) {
        event.preventDefault();
        (event.shiftKey ? nodes[nodes.length - 1] : nodes[0])?.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (trigger && document.contains(trigger)) trigger.focus?.();
    };
  }, []);

  return sheetRef;
}
