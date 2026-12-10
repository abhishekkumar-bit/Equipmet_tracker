import { useState } from 'react';
import { useApp } from '../context.jsx';
import { api } from '../lib/api.js';
import { formData } from '../lib/format.js';
import { Field } from '../components/ui.jsx';

export default function Login() {
  const { setMe } = useApp();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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
      <section className="login-side" aria-hidden="true">
        <svg className="lens hero" viewBox="0 0 32 32">
          <circle cx="16" cy="16" r="12.5" className="lens-ring" />
          <circle cx="16" cy="16" r="7.5" className="lens-iris" />
          <circle cx="16" cy="16" r="3" className="lens-pupil" />
          <circle cx="19.5" cy="12.5" r="1.4" className="lens-glint" />
        </svg>
        <p className="login-line">Every camera, POE switch and UPS, from the store to the police station.</p>
      </section>
      <form className="card login" onSubmit={submit}>
        <div>
          <h1>Log in</h1>
          <p className="muted">Equipment Tracker</p>
        </div>
        <Field label="Username"><input name="username" autoComplete="username" required autoFocus /></Field>
        <Field label="Password"><input name="password" type="password" autoComplete="current-password" required /></Field>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
    </div>
  );
}
