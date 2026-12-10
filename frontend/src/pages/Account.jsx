import { useState } from 'react';
import { useApp } from '../context.jsx';
import { api } from '../lib/api.js';
import { formData } from '../lib/format.js';
import { Field, PageHead } from '../components/ui.jsx';

export default function Account() {
  const { me, toast } = useApp();
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = formData(form);
    setError('');
    if (d.next !== d.again) { setError('The new passwords do not match'); return; }
    try {
      await api('/api/me/password', { method: 'POST', body: d });
      toast('Password changed');
      form.reset();
    } catch (err) { setError(err.message); }
  }

  return (
    <>
      <PageHead title="My account" />
      <section className="card">
        <dl className="details">
          <div><dt>Name</dt><dd>{me.name}</dd></div>
          <div><dt>Username</dt><dd>{me.username}</dd></div>
          <div><dt>Role</dt><dd>{me.role === 'admin' ? 'Admin' : 'Engineer (view only)'}</dd></div>
        </dl>
      </section>
      <form className="card form" onSubmit={submit}>
        <h2>Change password</h2>
        <div className="form-grid">
          <Field label="Current password"><input name="current" type="password" required autoComplete="current-password" /></Field>
          <Field label="New password"><input name="next" type="password" required minLength={8} autoComplete="new-password" /></Field>
          <Field label="Repeat new password"><input name="again" type="password" required minLength={8} autoComplete="new-password" /></Field>
        </div>
        {error && <p className="form-error">{error}</p>}
        <div className="actions"><button className="btn primary" type="submit">Change password</button></div>
      </form>
    </>
  );
}
