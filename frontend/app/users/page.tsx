'use client';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Protected, useAuth } from '../auth';
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
function Users() {
  const { token, user } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const headers = { authorization: `Bearer ${token}` };
  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError('');
    try {
      const r = await fetch(`${API}/users`, { headers, credentials: 'include' });
      const body = await r.json();
      if (!r.ok) throw new Error(body.message ?? 'Your role cannot view user management.');
      setItems(body);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Users could not be loaded'); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy('invite'); setError('');
    try {
      const response = await fetch(`${API}/users`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: String(form.get('email')), name: String(form.get('name')), role: String(form.get('role')) }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? 'Invitation failed');
      setMessage(body.setupToken ? `User invited. Setup token: ${body.setupToken}` : 'User invited.');
      event.currentTarget.reset(); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Invitation failed'); }
    finally { setBusy(''); }
  }
  async function status(id: string, active: boolean) {
    setBusy(id); setError('');
    try {
      const r = await fetch(`${API}/users/${id}/status`, { method: 'PATCH', headers: { ...headers, 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ active }) });
      if (!r.ok) throw new Error('User status update failed.');
      setMessage('User status updated.');
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'User status update failed.'); }
    finally { setBusy(''); }
  }
  async function role(id: string, role: string) {
    setBusy(id); setError('');
    try {
      const r = await fetch(`${API}/users/${id}/role`, { method: 'PATCH', headers: { ...headers, 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ role }) });
      if (!r.ok) throw new Error('Role update failed.');
      setMessage('User role updated.');
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Role update failed.'); }
    finally { setBusy(''); }
  }
  async function updateName(id: string, currentName: string) {
    const name = window.prompt('Display name', currentName)?.trim();
    if (!name) return;
    setBusy(id); setError('');
    try {
      const r = await fetch(`${API}/users/${id}`, { method: 'PATCH', headers: { ...headers, 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ name }) });
      if (!r.ok) throw new Error('Profile update failed.');
      setMessage('User profile updated.');
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Profile update failed.'); }
    finally { setBusy(''); }
  }
  const canManage = user?.role === 'SUPER_ADMIN' || user?.role === 'OWNER' || user?.role === 'ADMIN';
  const canAssignRole = user?.role === 'SUPER_ADMIN' || user?.role === 'OWNER';
  return <main className="shell">
    <aside className="sidebar"><div className="brand">pilgrim<span> / visibility</span></div><nav><a href="/">Overview</a><a href="/questions">Questions &amp; Signals</a><a href="/sources">Sources</a><a href="/visibility">AI Visibility</a><a href="/content">Content</a><a className="active" href="/users">User Management</a></nav></aside>
    <section className="main"><header><div><p className="eyebrow">ACCESS CONTROL</p><h1>User Management</h1></div><button onClick={() => void load()} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button></header>
      {error && <p role="alert" className="form-error">{error}</p>}{message && <p role="status">{message}</p>}<p>Signed in as {user?.role}.</p>
      {canManage && <form className="invite-form" onSubmit={invite}><h2>Invite user</h2><label>Name<input required minLength={2} name="name" /></label><label>Email<input required type="email" name="email" /></label><label>Role<select name="role"><option value="MEMBER">Member</option><option value="ADMIN">Admin</option><option value="VIEWER">Viewer</option>{user?.role === 'SUPER_ADMIN' && <option value="OWNER">Owner</option>}{user?.role === 'SUPER_ADMIN' && <option value="SUPER_ADMIN">Super admin</option>}</select></label><button disabled={busy === 'invite'}>{busy === 'invite' ? 'Inviting…' : 'Invite user'}</button></form>}
      {loading ? <p role="status">Loading users…</p> : items.map((item) => <article key={item._id}><b>{item.name}</b> · {item.email} · {item.role} · {item.active ? 'active' : 'inactive'}<div className="actions">
        {item._id !== user?.id && canManage && <button disabled={busy === item._id} onClick={() => void status(item._id, !item.active)}>{item.active ? 'Deactivate' : 'Activate'}</button>}
        {canManage && <button onClick={() => void updateName(item._id, item.name)}>Edit name</button>}
        {canAssignRole && item._id !== user?.id && <select aria-label={`Role for ${item.name}`} value={item.role} onChange={(event) => void role(item._id, event.target.value)}>
          {user?.role === 'SUPER_ADMIN' && <option value="OWNER">Owner</option>}
          {user?.role === 'SUPER_ADMIN' && <option value="SUPER_ADMIN">Super admin</option>}
          <option value="ADMIN">Admin</option><option value="MEMBER">Member</option><option value="VIEWER">Viewer</option>
        </select>}
      </div></article>)}
    </section>
  </main>;
}
export default function Page() { return <Protected><Users /></Protected>; }
