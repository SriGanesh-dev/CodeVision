import { CODE_EXAMPLES, type SupportedLanguage } from '../../codeExamples';
import type { RuntimeReadiness } from '../../hooks/useTraceRunner';
import type { ExecutionStatus } from '../../types/execution';

const LANGUAGES: SupportedLanguage[] = ['Python', 'Java', 'C'];

interface HeaderBarProps {
  workspaceMode: 'code' | 'algorithms';
  onModeChange: (mode: 'code' | 'algorithms') => void;
  language: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  onLoadExample: (id: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  runtimeReadiness: RuntimeReadiness;
  onRefreshHealth: () => void;
  status: ExecutionStatus;
  isPlaying: boolean;
  isRunningTests: boolean;
  analysisMode: 'runtime' | 'estimated' | '';
  onRun: () => void;
  onStop: () => void;
  onReset: () => void;
}

export default function HeaderBar({
  workspaceMode,
  onModeChange,
  language,
  onLanguageChange,
  onLoadExample,
  theme,
  onToggleTheme,
  runtimeReadiness,
  onRefreshHealth,
  status,
  isPlaying,
  isRunningTests,
  analysisMode,
  onRun,
  onStop,
  onReset,
}: HeaderBarProps) {
  const statusLabel = isPlaying
    ? 'Playing'
    : status === 'completed'
      ? 'Completed'
      : status === 'paused'
        ? 'Paused'
        : status === 'running'
          ? 'Running'
          : status === 'error'
            ? 'Error'
            : status === 'stopped'
              ? 'Stopped'
              : 'Ready';

  return (
    <header className="app-header">
      <div className="header-left">
        <div className="brand-mark">
          <span className="brand-logo" aria-hidden="true">
            C
          </span>
          <div className="brand-text">
            <strong>CodeVision</strong>
            <span>Code &amp; DSA Studio</span>
          </div>
        </div>

        <div className="header-divider" aria-hidden="true" />

        <div className="lang-switcher mode-switcher" role="group" aria-label="Workspace mode">
          <button
            type="button"
            className={`lang-pill${workspaceMode === 'code' ? ' active' : ''}`}
            onClick={() => onModeChange('code')}
          >
            Code
          </button>
          <button
            type="button"
            className={`lang-pill${workspaceMode === 'algorithms' ? ' active' : ''}`}
            onClick={() => onModeChange('algorithms')}
          >
            Algorithms
          </button>
        </div>

        {workspaceMode === 'code' && (
          <>
            <div className="lang-switcher" role="group" aria-label="Programming language">
              {LANGUAGES.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  className={`lang-pill${language === lang ? ' active' : ''}`}
                  disabled={status === 'running' || isRunningTests}
                  onClick={() => onLanguageChange(lang)}
                >
                  {lang}
                </button>
              ))}
            </div>

            <select
              className="example-select"
              aria-label="Load code example"
              value=""
              disabled={status === 'running' || isRunningTests}
              onChange={(event) => {
                if (event.target.value) onLoadExample(event.target.value);
              }}
            >
              <option value="">Examples…</option>
              {CODE_EXAMPLES.map((example) => (
                <option key={example.id} value={example.id}>
                  [{example.category}] {example.language}: {example.title}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      <div className="header-right">
        <button
          type="button"
          className="theme-toggle-btn"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
        >
          {theme === 'dark' ? '☀' : '☾'}
        </button>

        {workspaceMode === 'code' && (
          <div
            className={`health-chip health-${runtimeReadiness.state}`}
            role="status"
            aria-live="polite"
            title={runtimeReadiness.message}
          >
            <span className="health-dot" aria-hidden="true" />
            <span className="health-text">{runtimeReadiness.message}</span>
            <button
              type="button"
              className="health-refresh"
              onClick={onRefreshHealth}
              disabled={runtimeReadiness.state === 'checking'}
              title="Re-check runtime setup"
            >
              {runtimeReadiness.state === 'checking' ? '…' : '↻'}
            </button>
          </div>
        )}

        <span className={`status-chip status-${isPlaying ? 'playing' : status}`}>
          <span className="status-dot" aria-hidden="true" />
          {statusLabel}
        </span>

        {analysisMode && workspaceMode === 'code' && (
          <span className={`trace-mode-chip mode-${analysisMode}`}>
            {analysisMode === 'runtime' ? 'Runtime' : 'Estimated'}
          </span>
        )}

        <div className="header-actions">
          <button type="button" className="btn-reset" onClick={onReset} title="Reset trace">
            ↻ Reset
          </button>
          {workspaceMode === 'code' &&
            (status === 'running' ? (
              <button type="button" className="btn-stop" onClick={onStop}>
                ■ Stop
              </button>
            ) : (
              <button
                type="button"
                className="btn-run"
                onClick={onRun}
                disabled={isRunningTests}
              >
                ▶ Run &amp; Visualize
              </button>
            ))}
        </div>
      </div>
    </header>
  );
}
