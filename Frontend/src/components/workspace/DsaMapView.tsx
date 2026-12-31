import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Code2,
  Play,
  Search,
} from 'lucide-react';
import {
  ALL_STRIVER_PROBLEMS,
  STRIVER_DSA_STEPS,
  type DsaDifficulty,
  type DsaItemStatus,
} from '../../data/striverDsaMap';
import type { AlgorithmPresetId } from '../../algorithms/presets';
import { useDsaProgressStore } from '../../store/dsaProgressStore';

interface DsaMapViewProps {
  onOpenAlgoPreset: (presetId: AlgorithmPresetId) => void;
  onOpenExample: (exampleId: string) => void;
}

const STATUS_META: Record<DsaItemStatus, { label: string; icon: React.ReactNode }> = {
  not_started: { label: 'Todo', icon: <Circle size={12} /> },
  learning: { label: 'Learning', icon: <Clock size={12} /> },
  solved: { label: 'Solved', icon: <CheckCircle2 size={12} /> },
};

export default function DsaMapView({
  onOpenAlgoPreset,
  onOpenExample,
}: DsaMapViewProps) {
  const { progress, cycleStatus } = useDsaProgressStore();
  const [query, setQuery] = useState('');
  const [difficulty, setDifficulty] = useState<'All' | DsaDifficulty>('All');
  const [expandedStep, setExpandedStep] = useState<number | 'all'>(2);

  const solvedTotal = useMemo(
    () => ALL_STRIVER_PROBLEMS.filter((p) => progress[p.id] === 'solved').length,
    [progress],
  );
  const learningTotal = useMemo(
    () => ALL_STRIVER_PROBLEMS.filter((p) => progress[p.id] === 'learning').length,
    [progress],
  );
  const pct = Math.round((solvedTotal / Math.max(ALL_STRIVER_PROBLEMS.length, 1)) * 100);

  const filteredSteps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return STRIVER_DSA_STEPS.map((step) => ({
      ...step,
      problems: step.problems.filter((p) => {
        if (difficulty !== 'All' && p.difficulty !== difficulty) return false;
        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          p.pattern.toLowerCase().includes(q) ||
          step.title.toLowerCase().includes(q)
        );
      }),
    })).filter((step) => step.problems.length > 0);
  }, [difficulty, query]);

  return (
    <div className="page-scroll-view">
      <div className="dsa-map-container">
        <section className="dsa-hero-card">
          <div>
            <span className="hero-eyebrow">Striver A2Z DSA Roadmap</span>
            <h1>Interactive DSA Map</h1>
            <p className="meta-muted">
              Standalone roadmap built from the Striver A2Z DSA Sheet — 17 topics, no account
              required. Click any status badge to mark Todo → Learning → Solved.
            </p>
          </div>
          <div className="dsa-hero-stats">
            <div className="stat-box">
              <strong>{solvedTotal}</strong>
              <span>Solved</span>
            </div>
            <div className="stat-box">
              <strong>{learningTotal}</strong>
              <span>Learning</span>
            </div>
            <div className="stat-box">
              <strong>{ALL_STRIVER_PROBLEMS.length}</strong>
              <span>Total</span>
            </div>
            <div className="stat-box stat-accent">
              <strong>{pct}%</strong>
              <span>Done</span>
            </div>
          </div>
          <div className="overall-progress-track" aria-label={`Overall progress ${pct}%`}>
            <div className="overall-progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </section>

        <div className="dsa-toolbar">
          <div className="dsa-search-wrap">
            <Search size={14} className="dsa-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="dsa-search"
              placeholder="Search topics, patterns, or problems…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="lang-switcher" role="group" aria-label="Filter by difficulty">
            {(['All', 'Easy', 'Medium', 'Hard'] as const).map((level) => (
              <button
                key={level}
                type="button"
                className={`lang-pill${difficulty === level ? ' active' : ''}`}
                onClick={() => setDifficulty(level)}
              >
                {level}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="drawer-mini-btn"
            onClick={() => setExpandedStep((prev) => (prev === 'all' ? 1 : 'all'))}
          >
            {expandedStep === 'all' ? 'Collapse all' : 'Expand all'}
          </button>
        </div>

        <div className="dsa-steps-list">
          {filteredSteps.map((step) => {
            const stepSolved = step.problems.filter((p) => progress[p.id] === 'solved').length;
            const stepPct = Math.round((stepSolved / Math.max(step.problems.length, 1)) * 100);
            const isOpen =
              expandedStep === 'all' || expandedStep === step.stepNumber || query.trim().length > 0;

            return (
              <article className="dsa-step-card" key={step.stepNumber}>
                <button
                  type="button"
                  className="dsa-step-header"
                  onClick={() =>
                    setExpandedStep((cur) => (cur === step.stepNumber ? -1 : step.stepNumber))
                  }
                  aria-expanded={isOpen}
                >
                  <div className="dsa-step-num">{String(step.stepNumber).padStart(2, '0')}</div>
                  <div className="dsa-step-info">
                    <strong>{step.title}</strong>
                    <small>{step.summary}</small>
                  </div>
                  <div className="dsa-step-progress">
                    <span>
                      {stepSolved}/{step.problems.length}
                    </span>
                    <div className="mini-progress-track">
                      <div className="mini-progress-fill" style={{ width: `${stepPct}%` }} />
                    </div>
                  </div>
                  <span className="dsa-chevron">
                    {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </span>
                </button>

                {isOpen && (
                  <div className="dsa-problems-table">
                    {step.problems.map((problem) => {
                      const status = progress[problem.id] ?? 'not_started';
                      const meta = STATUS_META[status];
                      return (
                        <div className={`dsa-problem-row status-${status}`} key={problem.id}>
                          <button
                            type="button"
                            className={`status-cycle-btn status-btn-${status}`}
                            onClick={() => cycleStatus(problem.id)}
                            title="Click to cycle status"
                          >
                            {meta.icon}
                            <span>{meta.label}</span>
                          </button>
                          <div className="problem-title-cell">
                            <strong>{problem.title}</strong>
                            <span className="pattern-tag">{problem.pattern}</span>
                          </div>
                          <span className={`diff-badge diff-${problem.difficulty.toLowerCase()}`}>
                            {problem.difficulty}
                          </span>
                          <div className="problem-actions">
                            {problem.algoPreset && (
                              <button
                                type="button"
                                className="drawer-mini-btn action-viz"
                                onClick={() => onOpenAlgoPreset(problem.algoPreset!)}
                              >
                                <Play size={11} /> Visualize
                              </button>
                            )}
                            {problem.exampleId && (
                              <button
                                type="button"
                                className="drawer-mini-btn"
                                onClick={() => onOpenExample(problem.exampleId!)}
                              >
                                <Code2 size={11} /> Code
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
