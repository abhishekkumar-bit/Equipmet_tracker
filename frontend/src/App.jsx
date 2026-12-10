import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useApp } from './context.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Inventory from './pages/Inventory.jsx';
import UnitDetail from './pages/UnitDetail.jsx';
import Movements from './pages/Movements.jsx';
import RecordMovement from './pages/RecordMovement.jsx';
import AddStock from './pages/AddStock.jsx';
import Masters from './pages/Masters.jsx';
import Users from './pages/Users.jsx';
import Account from './pages/Account.jsx';

// First load (checking the login): the lens mark breathing on the indigo background.
const Splash = () => (
  <div className="splash" role="status">
    <svg className="lens big" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="12.5" className="lens-ring" />
      <circle cx="16" cy="16" r="7.5" className="lens-iris" />
      <circle cx="16" cy="16" r="3" className="lens-pupil" />
    </svg>
    <span className="visually-hidden">Loading…</span>
  </div>
);

function RequireLogin() {
  const { me, meta } = useApp();
  if (!me) return <Navigate to="/login" replace />;
  if (!meta) return <Splash />;
  return <Layout />;
}

// Engineers are sent back to the dashboard. The server also refuses their writes.
function AdminOnly() {
  const { isAdmin } = useApp();
  return isAdmin ? <Outlet /> : <Navigate to="/" replace />;
}

export default function App() {
  const { me } = useApp();
  if (me === undefined) return <Splash />;
  return (
    <Routes>
      <Route path="/login" element={me ? <Navigate to="/" replace /> : <Login />} />
      <Route element={<RequireLogin />}>
        <Route index element={<Dashboard />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="units/:id" element={<UnitDetail />} />
        <Route path="movements" element={<Movements />} />
        <Route path="account" element={<Account />} />
        <Route element={<AdminOnly />}>
          <Route path="record" element={<RecordMovement />} />
          <Route path="add" element={<AddStock />} />
          <Route path="masters" element={<Masters />} />
          <Route path="users" element={<Users />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
