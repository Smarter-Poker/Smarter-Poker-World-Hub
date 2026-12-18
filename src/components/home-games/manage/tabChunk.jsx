import dynamic from 'next/dynamic';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';

// Loads one manage tab or dialog as its own download.
//
// The import given to next/dynamic never rejects. next/dynamic leaves a failed
// import as an unhandled rejection, and the site-wide ChunkLoadRecovery answers
// that by reloading the page: for a host in a basement with no signal that
// replaced a working console with the browser's offline page. A failed download
// becomes a panel with Try Again instead, and it also tries again by itself
// when the connection returns.

const DialogFrame = createContext(null);

function Frame({ children }) {
  const dialog = useContext(DialogFrame);
  if (!dialog) return <div className="cmd-panel p-8 text-center">{children}</div>;
  if (!dialog.open) return null;
  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" data-pnm-home-games="true">
      <div className="cmd-panel w-full max-w-md p-8 text-center">
        {children}
        <button type="button" className="cmd-btn cmd-btn-secondary mt-4" onClick={dialog.close}>Cancel</button>
      </div>
    </div>
  );
}

export function PartLoading() {
  return (
    <Frame>
      <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE] mx-auto" aria-hidden="true" />
      <p className="text-sm text-[#9FB3C8] mt-2" role="status">Loading…</p>
    </Frame>
  );
}

export function retryable(load) {
  let ready = null;
  return function RetryablePart(props) {
    const [Part, setPart] = useState(() => ready);
    const [busy, setBusy] = useState(false);
    const [failedAgain, setFailedAgain] = useState(false);
    const alive = useRef(true);
    const attempt = useCallback(async () => {
      setBusy(true);
      try {
        ready = (await load()).default;
        if (alive.current) setPart(() => ready);
      } catch {
        if (alive.current) setFailedAgain(true);
      } finally {
        if (alive.current) setBusy(false);
      }
    }, []);
    useEffect(() => {
      alive.current = true;
      if (Part) return undefined;
      window.addEventListener('online', attempt);
      return () => { alive.current = false; window.removeEventListener('online', attempt); };
    }, [Part, attempt]);

    if (Part) return <Part {...props} />;
    return (
      <Frame>
        <p className="text-white font-semibold" role="alert">This Part Did Not Load</p>
        <p className="text-sm text-[#9FB3C8] mt-1">Check Your Signal, Then Try Again. Nothing You Typed Was Lost.</p>
        <div className="flex flex-wrap justify-center gap-2 mt-4">
          <button type="button" className="cmd-btn cmd-btn-primary flex items-center gap-2" disabled={busy} onClick={attempt}>
            <RefreshCw className={'w-4 h-4' + (busy ? ' animate-spin' : '')} aria-hidden="true" />
            {busy ? 'Trying…' : 'Try Again'}
          </button>
          {/* With a signal, a part that still fails was replaced by a newer release. */}
          {failedAgain && !busy && navigator.onLine !== false && (
            <button type="button" className="cmd-btn cmd-btn-secondary" onClick={() => window.location.reload()}>Reload Page</button>
          )}
        </div>
      </Frame>
    );
  };
}

export function tabChunk(load) {
  const settled = () => load().catch(() => ({ default: retryable(load) }));
  const Part = dynamic(settled, { ssr: false, loading: PartLoading });
  // Warms the browser's copy; a failure here is reported when the tab renders.
  Part.preload = () => { load().catch(() => {}); };
  return Part;
}

export function dialogChunk(load) {
  const Part = tabChunk(load);
  return function DialogPart(props) {
    const open = props.open !== false && props.isOpen !== false;
    return <DialogFrame.Provider value={{ open, close: props.onClose }}><Part {...props} /></DialogFrame.Provider>;
  };
}
