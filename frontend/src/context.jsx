import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, setUnauthorizedHandler } from './lib/api.js';
import DialogHost from './components/Dialog.jsx';

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

export function AppProvider({ children }) {
  const [me, setMe] = useState(undefined); // undefined = checking, null = logged out
  const [meta, setMeta] = useState(null);
  const [toastState, setToastState] = useState(null);
  const [dialog, setDialog] = useState(null);
  const toastTimer = useRef();

  const toast = useCallback((msg, kind = 'ok') => {
    setToastState({ msg, kind });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastState(null), kind === 'error' ? 6000 : 3500);
  }, []);

  const reloadMeta = useCallback(async () => {
    const m = await api('/api/meta');
    setMeta(m);
    return m;
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => { setMe(null); setMeta(null); });
    api('/api/me').then(r => setMe(r.user)).catch(() => setMe(null));
  }, []);

  useEffect(() => {
    if (me) reloadMeta().catch(e => toast(e.message, 'error'));
  }, [me, reloadMeta, toast]);

  const value = useMemo(() => ({
    me,
    meta,
    isAdmin: me?.role === 'admin',
    setMe,
    reloadMeta,
    toast,
    openDialog: setDialog,
    confirm: ({ title, message, onYes, label = 'Delete' }) =>
      setDialog({ title, body: <p>{message}</p>, onSubmit: onYes, submitLabel: label, danger: true }),
    logout: async () => {
      try { await api('/api/logout', { method: 'POST', body: {} }); } catch { /* ignore */ }
      setMe(null);
      setMeta(null);
    },
  }), [me, meta, reloadMeta, toast]);

  return (
    <AppContext.Provider value={value}>
      {children}
      {toastState && <div className={`toast ${toastState.kind}`} role="status">{toastState.msg}</div>}
      {dialog && <DialogHost {...dialog} onClose={() => setDialog(null)} />}
    </AppContext.Provider>
  );
}
