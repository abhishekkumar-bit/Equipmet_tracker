// Tells a barcode reader apart from a person typing. Keyboard-wedge readers "type" a code with
// characters a few ms apart and usually end with Enter (or Tab). People type 100+ ms apart.
//
// const d = createScanDetector({ onScan });   d.key(event, nowMs)  -> true if the event was part of a scan
// Call d.key() for keydown events that are NOT inside a text box.

export const SCAN = {
  MIN_LENGTH: 4,     // shortest code treated as a scan
  MAX_GAP_MS: 35,    // average time between characters of a scan
  RESET_MS: 100,     // a pause this long starts a new code
  NO_SUFFIX_MS: 120, // readers set up without Enter: the code ends after this pause
  NO_SUFFIX_MIN: 6,  // ...if it is at least this long
};

export function createScanDetector({ onScan, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let buf = '', first = 0, lastAt = 0, timer = null;

  const isScan = () => buf.length >= SCAN.MIN_LENGTH && (lastAt - first) / Math.max(1, buf.length - 1) <= SCAN.MAX_GAP_MS;
  const finish = () => {
    clearTimer(timer);
    const code = buf.trim(), ok = isScan();
    buf = '';
    if (ok && code) onScan(code);
    return ok;
  };

  return {
    reset() { buf = ''; clearTimer(timer); },
    // Returns true when the caller should preventDefault (the key belongs to a scan).
    key(e, now) {
      if (e.ctrlKey || e.altKey || e.metaKey) return false;
      if (now - lastAt > SCAN.RESET_MS) buf = '';
      if (e.key === 'Enter' || e.key === 'Tab') return buf ? finish() : false;
      if (e.key.length !== 1) return false;
      if (!buf) first = now;
      buf += e.key;
      lastAt = now;
      clearTimer(timer);
      timer = setTimer(() => { if (buf.length >= SCAN.NO_SUFFIX_MIN) finish(); else buf = ''; }, SCAN.NO_SUFFIX_MS);
      return buf.length > 1 && isScan();
    },
  };
}
