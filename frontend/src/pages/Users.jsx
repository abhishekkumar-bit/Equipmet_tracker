import { useApp } from '../context.jsx';
import { api } from '../lib/api.js';
import { useLoad } from '../lib/useLoad.js';
import { fmtDate, formData } from '../lib/format.js';
import { Chip, Field, Loaded, PageHead, Select } from '../components/ui.jsx';

const ROLES = [['engineer', 'Engineer (view only)'], ['admin', 'Admin']];

export default function Users() {
  const { me, toast, openDialog, setMe } = useApp();
  const state = useLoad(() => api('/api/users'), []);

  async function create(e) {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      await api('/api/users', { method: 'POST', body: formData(form) });
      toast('User created');
      form.reset();
      state.reload();
    } catch (err) { toast(err.message, 'error'); }
  }

  const edit = u => {
    const self = u.id === me.id;
    openDialog({
      title: `Edit ${u.username}`,
      body: (
        <>
          <Field label="Full name"><input name="name" defaultValue={u.name} required maxLength={80} /></Field>
          <Field label="Role"><Select name="role" defaultValue={u.role} options={ROLES} disabled={self} /></Field>
          <Field label="Status">
            <Select name="active" defaultValue={u.active ? '1' : '0'} options={[['1', 'Active'], ['0', 'Disabled (cannot log in)']]} disabled={self} />
          </Field>
          {self && <p className="hint">You cannot change your own role or disable yourself.</p>}
        </>
      ),
      onSubmit: async d => { await api(`/api/users/${u.id}`, { method: 'PUT', body: d }); toast('User saved'); state.reload(); },
    });
  };

  const resetPassword = u => openDialog({
    title: `Reset password: ${u.username}`,
    body: (
      <Field label="New password" hint="They will be logged out everywhere and must use the new password.">
        <input name="password" type="text" required minLength={8} autoComplete="new-password" />
      </Field>
    ),
    onSubmit: async d => {
      await api(`/api/users/${u.id}`, { method: 'PUT', body: d });
      toast('Password reset');
      if (u.id === me.id) setMe(null); else state.reload();
    },
  });

  return (
    <>
      <PageHead title="Users" />
      <section className="card">
        <h2>Create login</h2>
        <p className="help">
          <b>Engineers</b> can only view the dashboard, inventory and dispatch log. They cannot add, change, delete or export anything.{' '}
          <b>Admins</b> can do everything.
        </p>
        <form className="inline-form" onSubmit={create}>
          <div className="grow"><Field label="Full name"><input name="name" required maxLength={80} /></Field></div>
          <Field label="Username">
            <input name="username" required pattern="[A-Za-z0-9._\-]{3,32}" title="3–32 letters, numbers, dot, dash or underscore" autoComplete="off" />
          </Field>
          <Field label="Password"><input name="password" type="text" required minLength={8} autoComplete="new-password" placeholder="min. 8 characters" /></Field>
          <Field label="Role"><Select name="role" defaultValue="engineer" options={ROLES} /></Field>
          <button className="btn primary" type="submit">Create</button>
        </form>
      </section>
      <section className="card">
        <h2>All users</h2>
        <Loaded state={state}>{users => (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Status</th><th>Created</th><th /></tr></thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id}>
                    <td>{u.name}{u.id === me.id && <span className="muted"> (you)</span>}</td>
                    <td>{u.username}</td>
                    <td>{u.role === 'admin' ? <Chip cls="st-staff">Admin</Chip> : <Chip cls="st-site">Engineer</Chip>}</td>
                    <td>{u.active ? <Chip cls="c-ok">Active</Chip> : <Chip cls="c-scrap">Disabled</Chip>}</td>
                    <td className="nowrap">{fmtDate(u.created_at)}</td>
                    <td className="actions-cell">
                      <button className="btn small" type="button" onClick={() => edit(u)}>Edit</button>{' '}
                      <button className="btn small" type="button" onClick={() => resetPassword(u)}>Reset password</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}</Loaded>
      </section>
    </>
  );
}
