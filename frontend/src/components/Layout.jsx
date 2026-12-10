import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context.jsx';
import { ScanIndicator, ScannerProvider, beep, findBySerial } from '../scanner.jsx';

const NAV = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/inventory', label: 'Inventory' },
  { to: '/movements', label: 'Movement log' },
  { section: 'Admin', admin: true },
  { to: '/record', label: 'Record movement', admin: true },
  { to: '/add', label: 'Add stock', admin: true },
  { to: '/masters', label: 'Masters', admin: true },
  { to: '/users', label: 'Users', admin: true },
  { section: 'Account' },
  { to: '/account', label: 'My account' },
];

export default function Layout() {
  const { me, isAdmin, logout, toast, openDialog } = useApp();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [location.pathname, location.search]);

  // Scan on any page without its own scan handling: open the unit.
  // An unknown serial: admins are offered "Add stock" with the serial filled in.
  const openScanned = async code => {
    try {
      const u = await findBySerial(code);
      if (u) {
        beep(true);
        navigate(`/units/${u.id}`);
        return;
      }
      beep(false);
      if (isAdmin) {
        openDialog({
          title: 'Serial not found',
          body: <p><b className="mono">{code}</b> is not in the system yet. Add it as new stock?</p>,
          submitLabel: 'Add stock',
          onSubmit: async () => navigate(`/add?${new URLSearchParams({ serial: code })}`),
        });
      } else toast(`${code} is not in the system`, 'error');
    } catch (err) {
      beep(false);
      toast(err.message, 'error');
    }
  };

  return (
    <ScannerProvider fallback={openScanned}>
      <header className="topbar">
        <button className="btn small nav-toggle" type="button" aria-label="Menu" onClick={() => setOpen(o => !o)}>☰</button>
        <div className="brand">Equipment Tracker<small>Cameras · POE · UPS</small></div>
        <div className="spacer" />
        <ScanIndicator />
        <div className="who">{me.name}<span className="role-badge">{me.role}</span></div>
        <button className="btn small" type="button" onClick={logout}>Log out</button>
      </header>
      <div className="layout">
        <nav className={`sidebar ${open ? 'open' : ''}`}>
          {NAV.filter(n => !n.admin || isAdmin).map(n => (n.section
            ? <div key={n.section} className="nav-sep">{n.section}</div>
            : <NavLink key={n.to} to={n.to} end={n.end}>{n.label}</NavLink>))}
        </nav>
        <main className="view"><Outlet /></main>
      </div>
    </ScannerProvider>
  );
}
