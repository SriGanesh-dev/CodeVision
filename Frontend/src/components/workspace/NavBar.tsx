import type { ReactNode } from 'react';
import { Code2, Map, Moon, Shuffle, Sun, User } from 'lucide-react';
import type { AuthUser } from '../../store/authStore';

export type NavPage = 'code' | 'algos' | 'dsa-map' | 'profile';

interface NavBarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
  solvedCount: number;
  totalProblems: number;
}

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: ReactNode }> = [
  { id: 'code', label: 'Code', icon: <Code2 size={15} /> },
  { id: 'algos', label: 'Algos', icon: <Shuffle size={15} /> },
  { id: 'dsa-map', label: 'DSA Map', icon: <Map size={15} /> },
  { id: 'profile', label: 'Profile', icon: <User size={15} /> },
];

export default function NavBar({
  activePage,
  onNavigate,
  theme,
  onToggleTheme,
  user,
  onOpenAuth,
  solvedCount,
  totalProblems,
}: NavBarProps) {
  return (
    <nav className="primary-navbar" aria-label="Primary navigation">
      <div className="nav-brand">
        <span className="brand-logo" aria-hidden="true">
          C
        </span>
        <div className="brand-text">
          <strong>CodeVision</strong>
          <span>Code &amp; DSA Studio</span>
        </div>
      </div>

      <div className="nav-links" role="tablist" aria-label="Sections">
        {NAV_ITEMS.map((item) => {
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`nav-link-btn${isActive ? ' active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              <span className="nav-link-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span>{item.label}</span>
              {item.id === 'dsa-map' && (
                <span className="nav-pill-count">
                  {solvedCount}/{totalProblems}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="nav-right">
        <button
          type="button"
          className="theme-toggle-btn"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        {user ? (
          <button
            type="button"
            className="nav-user-chip"
            onClick={() => onNavigate('profile')}
            title={`Signed in as ${user.email}`}
          >
            <span className="nav-avatar">{user.name.charAt(0).toUpperCase()}</span>
            <span className="nav-user-name">{user.name.split(' ')[0]}</span>
          </button>
        ) : (
          <button type="button" className="btn-auth-cta" onClick={onOpenAuth}>
            Sign In
          </button>
        )}
      </div>
    </nav>
  );
}
