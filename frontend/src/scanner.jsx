import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from './lib/api.js';
import { createScanDetector } from './lib/scanDetect.js';
import Icon from './components/Icon.jsx';

// Barcode readers (USB / Bluetooth / 2.4 GHz "keyboard wedge" readers) type the code very fast and
// usually press Enter at the end; lib/scanDetect.js tells that apart from a person typing.
// Scans are handled here only when the cursor is NOT in a text box: a box gets the characters itself
// (the serial boxes and unit search already handle scanned input + Enter).
//
// Pages take over scans with useScan(handler). Otherwise the default handler in Layout runs.

const ScanContext = createContext(null);

const isEditable = el => el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

// Short beep: high = found, low = problem. Browsers allow sound only after the user has clicked the page once.
let audio;
export function beep(ok = true) {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = ok ? 1400 : 300;
    g.gain.setValueAtTime(0.15, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + (ok ? 0.12 : 0.35));
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + (ok ? 0.12 : 0.35));
  } catch { /* no sound available */ }
}

// The unit with exactly this serial (any letter case), or null.
export async function findBySerial(code) {
  const rows = await api(`/api/units?q=${encodeURIComponent(code)}`);
  const key = code.trim().toUpperCase();
  return rows.find(u => u.serial.toUpperCase() === key) || null;
}

export function ScannerProvider({ fallback, children }) {
  const handlers = useRef([]);           // stack: the newest page handler gets the scan
  const fallbackRef = useRef(fallback);
  fallbackRef.current = fallback;
  const [last, setLast] = useState(null); // { code, at } for the top bar indicator

  const dispatch = useCallback(code => {
    setLast({ code, at: Date.now() });
    const h = handlers.current[handlers.current.length - 1];
    Promise.resolve((h ? h.current : fallbackRef.current)?.(code)).catch(() => {});
  }, []);

  useEffect(() => {
    const detector = createScanDetector({ onScan: dispatch });
    const onKey = e => {
      if (isEditable(document.activeElement)) { detector.reset(); return; } // the text box gets the characters
      // A key that belongs to a scan must not act on the page (e.g. Enter on a focused button, space scrolling).
      if (detector.key(e, performance.now())) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); detector.reset(); };
  }, [dispatch]);

  return <ScanContext.Provider value={{ handlers, last, dispatch }}>{children}</ScanContext.Provider>;
}

// A page handles scans while it is open. handler(code) may be async.
export function useScan(handler) {
  const ctx = useContext(ScanContext);
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!ctx) return undefined;
    const list = ctx.handlers.current;
    list.push(ref);
    return () => { const i = list.indexOf(ref); if (i >= 0) list.splice(i, 1); };
  }, [ctx]);
}

export const useLastScan = () => useContext(ScanContext)?.last ?? null;

// Top bar: shows that the scanner is listening, and flashes the last code read.
export function ScanIndicator() {
  const last = useLastScan();
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (!last) return undefined;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 1500);
    return () => clearTimeout(t);
  }, [last]);
  return (
    <div className={`scan-indicator ${flash ? 'flash' : ''}`}
      title="Barcode reader: scan anywhere (outside a text box) to open or add a unit">
      <span className="scan-dot" aria-hidden="true" />
      <Icon name="scan" size={16} />
      <span className="scan-text" aria-live="polite">{flash && last ? last.code : 'Scanner ready'}</span>
    </div>
  );
}
