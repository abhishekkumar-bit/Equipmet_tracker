import { useState } from 'react';
import { useApp } from '../context.jsx';
import { api } from '../lib/api.js';
import { formData } from '../lib/format.js';

const Mark = () => (
  <svg className="lens" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="6" className="lens-ring" />
    <circle cx="16" cy="16" r="7" className="lens-iris" />
    <circle cx="16" cy="16" r="2.6" className="lens-pupil" />
  </svg>
);

// Line drawings of the four tracked devices.
const DEVICES = [
  ['Dome camera', (
    <>
      <path d="M8 22h32" />
      <path d="M11 22a13 13 0 0 1 26 0" />
      <circle cx="24" cy="17" r="4" />
      <path d="M14 26h20" />
    </>
  )],
  ['Bullet camera', (
    <>
      <rect x="6" y="13" width="28" height="11" rx="2" />
      <path d="M34 15l6-2v11l-6-2" />
      <circle cx="12" cy="18.5" r="2.5" />
      <path d="M22 24v6M16 30h12" />
    </>
  )],
  ['POE switch', (
    <>
      <rect x="4" y="15" width="40" height="14" rx="2" />
      <path d="M9 20h3v4H9zM15 20h3v4h-3zM21 20h3v4h-3zM27 20h3v4h-3z" />
      <circle cx="38" cy="22" r="1.4" />
    </>
  )],
  ['UPS', (
    <>
      <rect x="14" y="6" width="20" height="34" rx="2" />
      <rect x="18" y="11" width="12" height="6" rx="1" />
      <circle cx="24" cy="29" r="3" />
      <path d="M24 26.5v2" />
    </>
  )],
];

export default function Login() {
  const { setMe } = useApp();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api('/api/login', { method: 'POST', body: formData(e.currentTarget) });
      setMe(r.user);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <aside className="login-panel">
        <div className="login-brand"><Mark /><span>Equipment Tracker</span></div>

        <div className="login-copy">
          <h2>Every device, from the store to the police station.</h2>
          <p>Stock, issues, installations and repairs for cameras, POE switches and UPS across Rajasthan, in one record.</p>
        </div>

        <ul className="device-strip" aria-label="Tracked equipment">
          {DEVICES.map(([name, art]) => (
            <li key={name}>
              <svg viewBox="0 0 48 44" aria-hidden="true">{art}</svg>
              <span>{name}</span>
            </li>
          ))}
        </ul>
      </aside>

      <main className="login-main">
        <form className="login-form" onSubmit={submit}>
          <div className="login-brand mobile-only"><Mark /><span>Equipment Tracker</span></div>
          <div>
            <h1>Sign in</h1>
            <p className="muted">Use the username and password your administrator gave you.</p>
          </div>

          <label>Username
            <input name="username" autoComplete="username" required autoFocus />
          </label>

          <label>Password
            <span className="pw-field">
              <input name="password" type={show ? 'text' : 'password'} autoComplete="current-password" required />
              <button type="button" className="pw-toggle" onClick={() => setShow(s => !s)}
                aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
                {show ? 'Hide' : 'Show'}
              </button>
            </span>
          </label>

          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="login-foot">Forgot your password? Ask an administrator to reset it.</p>
        </form>
      </main>
    </div>
  );
}
