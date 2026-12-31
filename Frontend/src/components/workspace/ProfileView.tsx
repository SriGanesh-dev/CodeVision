import { LogOut, Map, RotateCcw, User } from 'lucide-react';
import { toast } from 'sonner';
import { ALL_STRIVER_PROBLEMS, STRIVER_DSA_STEPS } from '../../data/striverDsaMap';
import { useDsaProgressStore } from '../../store/dsaProgressStore';

interface ProfileViewProps {
  user: { id?: string; name?: string; email?: string } | null;
  onLogout: () => void;
  onNavigateMap: () => void;
}

export default function ProfileView({ user, onLogout, onNavigateMap }: ProfileViewProps) {
  const { progress, resetAll } = useDsaProgressStore();

  const solved = ALL_STRIVER_PROBLEMS.filter((p) => progress[p.id] === 'solved').length;
  const learning = ALL_STRIVER_PROBLEMS.filter((p) => progress[p.id] === 'learning').length;
  const total = ALL_STRIVER_PROBLEMS.length;
  const pct = Math.round((solved / Math.max(total, 1)) * 100);

  return (
    <div className="page-scroll-view">
      <div className="profile-container">
        <section className="profile-hero-card">
          <div className="profile-avatar-lg">
            {user?.name ? user.name.charAt(0).toUpperCase() : <User size={26} />}
          </div>
          <div className="profile-identity">
            <h1>{user?.name || 'Developer'}</h1>
            <p className="meta-muted">
              {user?.email ? `${user.email} · Signed in` : 'Local session'}
            </p>
          </div>
          <div className="profile-hero-actions">
            <button type="button" className="btn-stop" onClick={onLogout}>
              <LogOut size={14} /> Sign Out
            </button>
          </div>
        </section>

        <section className="profile-stats-grid">
          <div className="profile-stat-card">
            <span>DSA Map Solved</span>
            <strong>
              {solved} <small>/ {total}</small>
            </strong>
          </div>
          <div className="profile-stat-card">
            <span>Learning</span>
            <strong>{learning}</strong>
          </div>
          <div className="profile-stat-card">
            <span>Completion</span>
            <strong>{pct}%</strong>
          </div>
          <div className="profile-stat-card">
            <span>Account</span>
            <strong className="text-success">Active</strong>
          </div>
        </section>

        <section className="profile-breakdown-card">
          <div className="stage-header">
            <div className="stage-title">
              <Map size={14} />
              <span>Striver A2Z Topic Progress</span>
            </div>
            <div className="profile-breakdown-actions">
              <button type="button" className="drawer-mini-btn" onClick={onNavigateMap}>
                Open DSA Map
              </button>
              <button
                type="button"
                className="drawer-mini-btn danger-outline"
                onClick={() => {
                  resetAll();
                  toast.info('DSA Map progress cleared.');
                }}
                disabled={solved === 0 && learning === 0}
              >
                <RotateCcw size={11} /> Reset
              </button>
            </div>
          </div>

          <div className="topic-bars-grid">
            {STRIVER_DSA_STEPS.map((step) => {
              const s = step.problems.filter((p) => progress[p.id] === 'solved').length;
              const p = Math.round((s / Math.max(step.problems.length, 1)) * 100);
              return (
                <div className="topic-bar-item" key={step.stepNumber}>
                  <div className="topic-bar-top">
                    <strong>
                      {step.stepNumber}. {step.shortTitle}
                    </strong>
                    <span>
                      {s}/{step.problems.length}
                    </span>
                  </div>
                  <div className="mini-progress-track">
                    <div className="mini-progress-fill" style={{ width: `${p}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
