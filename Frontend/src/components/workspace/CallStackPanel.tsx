import type { CallFrame } from '../../types/execution';

interface CallStackPanelProps {
  frames: CallFrame[];
  hasSteps: boolean;
}

export default function CallStackPanel({ frames, hasSteps }: CallStackPanelProps) {
  const reversed = [...frames].reverse();

  return (
    <div className="vars-card callstack-card">
      <div className="stage-header">
        <div className="stage-title">
          <span>Call Stack</span>
          <span className="count-pill">{frames.length}</span>
        </div>
        <span className="meta-muted">
          {frames.length > 0 ? `Depth ${frames.length}` : 'Recursion frames'}
        </span>
      </div>

      <div className="vars-body">
        {reversed.length > 0 ? (
          <div className="callstack-list">
            {reversed.map((frame, idx) => {
              const isTop = idx === 0;
              const args = Object.entries(frame.arguments);
              return (
                <div
                  key={frame.frameId}
                  className={`callframe-row${isTop ? ' is-active' : ''}`}
                  style={{ marginLeft: `${Math.min(frame.depth * 10, 40)}px` }}
                >
                  <div className="callframe-head">
                    <strong>
                      {frame.functionName}({args.map(([k, v]) => `${k}=${v}`).join(', ')})
                    </strong>
                    <div className="callframe-badges">
                      {isTop && <span className="pointer-pill">ACTIVE</span>}
                      {frame.callLine && <span className="callframe-line">L{frame.callLine}</span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="vars-empty">
            {hasSteps
              ? 'Top-level scope (no active function calls).'
              : 'Run a recursive example (like Fibonacci or DFS) to inspect stack frames.'}
          </p>
        )}
      </div>
    </div>
  );
}
