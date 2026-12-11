import { useLayoutEffect, useRef, useState } from 'react';

const MAX = 340;     // tallest a list gets
const ENOUGH = 220;  // room below that is enough to open downward
const GAP = 12;      // space kept from the window edge
const TOPBAR = 52;   // sticky top bar covers this much of the window

// Keeps a drop-down list inside the window: opens it upward when there is more room above,
// and caps its height to the room available. Returns a ref for the box the list hangs from.
export function useDropFit(open) {
  const anchorRef = useRef(null);
  const [fit, setFit] = useState({ up: false, maxHeight: MAX });

  useLayoutEffect(() => {
    if (!open) return undefined;
    const measure = () => {
      const r = anchorRef.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - GAP;
      const above = r.top - TOPBAR - GAP;
      const up = below < ENOUGH && above > below;
      const maxHeight = Math.max(120, Math.min(MAX, up ? above : below));
      setFit(f => (f.up === up && f.maxHeight === maxHeight ? f : { up, maxHeight }));
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open]);

  return { anchorRef, listClass: fit.up ? 'combo-list up' : 'combo-list', listStyle: { maxHeight: fit.maxHeight } };
}
