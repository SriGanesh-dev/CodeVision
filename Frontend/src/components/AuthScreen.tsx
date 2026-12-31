import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import './AuthScreen.css';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export type AuthUser = {
  id: string;
  name: string;
  email: string;
};

type AuthScreenProps = {
  onAuthenticated: (token: string, user: AuthUser) => void;
};

const QUOTES = [
  ['Code is poetry with a purpose.', 'Every line is a step toward mastery.'],
  ['Small progress is still progress.', 'One problem, one concept, one day at a time.'],
  ['Learn. Trace. Understand.', 'Great developers see what their code is doing.'],
];

export default function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [quoteIndex, setQuoteIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(
      () => setQuoteIndex((current) => (current + 1) % QUOTES.length),
      6000,
    );
    return () => window.clearInterval(timer);
  }, []);

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setError('');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/auth/${mode === 'register' ? 'register' : 'login'}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: mode === 'register' ? name : undefined,
            email,
            password,
          }),
        },
      );
      if (!response.headers.get('content-type')?.includes('json')) {
        throw new Error(
          'The server returned an unexpected response. Check that the backend is running and the API URL is correct.',
        );
      }
      const payload = (await response.json()) as {
        token?: string;
        user?: AuthUser;
        error?: string;
      };
      if (!response.ok || !payload.token || !payload.user) {
        throw new Error(payload.error ?? 'Authentication failed.');
      }
      onAuthenticated(payload.token, payload.user);
    } catch (submitError) {
      const msg = submitError instanceof Error ? submitError.message : 'Authentication failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-orb auth-orb-one" />
      <div className="auth-orb auth-orb-two" />
      <section className="auth-showcase" aria-label="CodeVision introduction">
        <div className="auth-visual">
          <div className="brand-logo-stage">
            <div className="logo-square">
              <img className="auth-feature-logo" src="/visualize-ai-mark.png" alt="" />
            </div>
            <div className="logo-caption">
              <strong>Visualize AI</strong>
            </div>
          </div>
          <div className="structure-strip" aria-label="Animated data structure previews">
            <div className="structure-card array-card" aria-hidden="true">
              <span className="structure-label">ARRAY</span>
              <div className="array-cells">
                <i>4</i><i>8</i><i>12</i><i>16</i>
              </div>
            </div>
            <div className="structure-card stack-card" aria-hidden="true">
              <span className="structure-label">STACK</span>
              <div className="stack-items"><i /><i /><i /></div>
            </div>
            <div className="structure-card queue-card" aria-hidden="true">
              <span className="structure-label">QUEUE</span>
              <div className="queue-items"><i>A</i><i>B</i><i>C</i></div>
            </div>
            <div className="structure-card tree-card" aria-hidden="true">
              <span className="structure-label">BINARY TREE</span>
              <svg viewBox="0 0 96 54" role="presentation">
                <path d="M48 13 25 34M48 13l23 21" />
                <circle cx="48" cy="10" r="7" />
                <circle cx="23" cy="37" r="7" />
                <circle cx="73" cy="37" r="7" />
              </svg>
            </div>
          </div>
        </div>

        <blockquote key={quoteIndex} className="auth-quote">
          <p>“{QUOTES[quoteIndex][0]}”</p>
          <footer>{QUOTES[quoteIndex][1]}</footer>
        </blockquote>
      </section>

      <section className="auth-panel">
        <div className="auth-form-wrap">
          <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={mode === 'login' ? 'active' : ''}
              onClick={() => switchMode('login')}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={mode === 'register' ? 'active' : ''}
              onClick={() => switchMode('register')}
            >
              Create account
            </button>
          </div>

          <div className="auth-heading">
            <span>{mode === 'login' ? 'WELCOME BACK' : 'START YOUR JOURNEY'}</span>
            <h1>{mode === 'login' ? 'Continue learning.' : 'Create your workspace.'}</h1>
            <p>
              {mode === 'login'
                ? 'Sign in to keep tracing, visualizing, and growing.'
                : 'Build a daily learning habit with code you can understand.'}
            </p>
          </div>

          <form className="auth-form" onSubmit={submit}>
            {mode === 'register' && (
              <label>
                <span>Display name</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Ada Lovelace"
                  autoComplete="name"
                  minLength={2}
                  required
                />
              </label>
            )}
            <label>
              <span>Email address</span>
              <input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                type="email"
                autoComplete="email"
                required
              />
            </label>
            <label>
              <span>Password</span>
              <div className="password-field">
                <input
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter password'}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  minLength={mode === 'register' ? 8 : undefined}
                  required
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((current) => !current)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </label>
            {error && <div className="auth-error" role="alert">{error}</div>}
            <button className="auth-submit" type="submit" disabled={submitting}>
              <span>{submitting ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</span>
              <b aria-hidden="true">→</b>
            </button>
          </form>

         
        </div>
      </section>
    </main>
  );
}
