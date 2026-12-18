import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth.jsx';
import { currentMonth } from '../format.js';
import { useMonth } from '../hooks.js';

const LINKS = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/transactions', label: 'Transactions' },
  { to: '/categories', label: 'Categories' },
  { to: '/income', label: 'Income' },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const [month] = useMonth();
  // Moving between pages keeps the month you were looking at.
  const search = month === currentMonth() ? '' : `?month=${month}`;

  return (
    <div className="app">
      <header className="topbar">
        <NavLink to={{ pathname: '/', search }} className="brand">
          <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true">
            <rect x="3" y="8" width="26" height="18" rx="3" fill="currentColor" />
            <path d="M3 11l13 8 13-8" fill="none" stroke="var(--surface-1)" strokeWidth="2.5" strokeLinejoin="round" />
          </svg>
          Budgetary
        </NavLink>
        <nav aria-label="Main">
          {LINKS.map((l) => (
            <NavLink key={l.to} to={{ pathname: l.to, search }} end={l.end} className="nav-link">
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="user">
          <span className="user-name">{user?.username}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => logout()}>
            Log out
          </button>
        </div>
      </header>
      <main className="page">
        <Outlet />
      </main>
    </div>
  );
}
