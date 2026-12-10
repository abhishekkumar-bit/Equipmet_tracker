import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context.jsx';
import { ScanIndicator, ScannerProvider, beep, findBySerial } from '../scanner.jsx';
import Icon from './Icon.jsx';

const NAV = [
  { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
  { to: '/inventory', label: 'Inventory', icon: 'inventory' },
  { to: '/movements', label: 'Movement log', icon: 'log' },
  { section: 'Admin', admin: true },
  { to: '/record', label: 'Record movement', icon: 'move', admin: true },
  { to: '/add', label: 'Add stock', icon: 'add', admin: true },
  { to: '/masters', label: 'Masters', icon: 'masters', admin: true },
  { to: '/users', label: 'Users', icon: 'users', admin: true },
  { section: 'Account' },
  { to: '/account', label: 'My account', icon: 'account' },
];

// The brand mark: a camera lens.
const Lens = () => (
  <svg className="lens" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="12.5" className="lens-ring" />
    <circle cx="16" cy="16" r="7.5" className="lens-iris" />
    <circle cx="16" cy="16" r="3" className="lens-pupil" />
    <circle cx="19.5" cy="12.5" r="1.4" className="lens-glint" />
  </svg>
);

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

  const initials = me.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <ScannerProvider fallback={openScanned}>
      <div className="shell">
        <nav className={`sidebar ${open ? 'open' : ''}`} aria-label="Main">
          <div className="brand">
            <Lens />
            <div>
              <div className="brand-name">Equipment Tracker</div>
              <div className="brand-sub">Cameras, POE switches and UPS</div>
            </div>
          </div>
          <div className="nav-list">
            {NAV.filter(n => !n.admin || isAdmin).map(n => (n.section
              ? <div key={n.section} className="nav-sep">{n.section}</div>
              : (
                <NavLink key={n.to} to={n.to} end={n.end}>
                  <Icon name={n.icon} />
                  <span>{n.label}</span>
                </NavLink>
              )))}
          </div>
          <div className="me-card">
            <span className="avatar" aria-hidden="true">{initials}</span>
            <div className="me-text">
              <div className="me-name">{me.name}</div>
              <div className="me-role">{me.role === 'admin' ? 'Administrator' : 'Engineer'}</div>
            </div>
          </div>
        </nav>
        {open && <div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" />}

        <div className="main-col">
          <header className="topbar">
            <button className="icon-btn nav-toggle" type="button" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
              <Icon name="menu" size={20} />
            </button>
            <div className="topbar-brand"><Lens /> Equipment Tracker</div>
            <div className="spacer" />
            <ScanIndicator />
            <button className="btn ghost logout" type="button" onClick={logout}>
              <Icon name="logout" size={17} /><span>Log out</span>
            </button>
          </header>
          {/* key: each page fades in when you navigate to it */}
          <main className="view" key={location.pathname}><Outlet /></main>
        </div>
      </div>
    </ScannerProvider>
  );
}
