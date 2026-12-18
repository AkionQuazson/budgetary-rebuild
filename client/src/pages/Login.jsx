import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { FormError } from '../components/ui.jsx';

export default function Login() {
  const { login, notice } = useAuth();
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const isRegister = mode === 'register';

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(mode, username, password);
    } catch (err) {
      setError(err);
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <svg viewBox="0 0 32 32" width="36" height="36" aria-hidden="true">
            <rect x="3" y="8" width="26" height="18" rx="3" fill="var(--accent)" />
            <path d="M3 11l13 8 13-8" fill="none" stroke="var(--surface-1)" strokeWidth="2.5" strokeLinejoin="round" />
          </svg>
          <h1>Budgetary</h1>
          <p>Give every dollar an envelope.</p>
        </div>

        {notice && <p className="alert alert-info">{notice}</p>}

        <form onSubmit={submit} className="form">
          <h2>{isRegister ? 'Create an account' : 'Log in'}</h2>
          <div className="field">
            <label htmlFor="username">Username</label>
            <input id="username" autoComplete="username" value={username} required autoFocus onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              value={password}
              required
              minLength={isRegister ? 8 : undefined}
              onChange={(e) => setPassword(e.target.value)}
            />
            {isRegister && <p className="hint">At least 8 characters.</p>}
          </div>
          <FormError error={error} />
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'One moment…' : isRegister ? 'Create account' : 'Log in'}
          </button>
        </form>

        <p className="auth-switch">
          {isRegister ? 'Already have an account?' : 'New here?'}{' '}
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setMode(isRegister ? 'login' : 'register');
              setError(null);
            }}
          >
            {isRegister ? 'Log in' : 'Create an account'}
          </button>
        </p>
      </div>
    </div>
  );
}
