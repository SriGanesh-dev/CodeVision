import { useEffect, useState } from 'react';
import { Loader2, Square } from 'lucide-react';

interface ExecutionLoaderProps {
  language: string;
  onStop: () => void;
}

function getStageMessage(elapsedMs: number, language: string): string {
  if (elapsedMs < 1500) return `Sending ${language} code to sandbox…`;
  if (elapsedMs < 4000) return `Starting ${language} runtime & tracing…`;
  if (elapsedMs < 8000) return 'Capturing variables & data structure steps…';
  return 'Almost done — finalizing animation timeline…';
}

export default function ExecutionLoader({ language, onStop }: ExecutionLoaderProps) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const interval = window.setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, 100);
    return () => window.clearInterval(interval);
  }, []);

  const seconds = (elapsedMs / 1000).toFixed(1);

  return (
    <div className="exec-loader-card" role="status" aria-live="polite">
      <div className="exec-loader-spinner-wrap" aria-hidden="true">
        <Loader2 size={28} className="exec-loader-spinner" />
      </div>

      <div className="exec-loader-copy">
        <strong>Running {language} trace</strong>
        <span>{getStageMessage(elapsedMs, language)}</span>
      </div>

      <div className="exec-loader-bar" aria-hidden="true">
        <div className="exec-loader-bar-fill" />
      </div>

      <div className="exec-loader-footer">
        <span className="exec-loader-time">{seconds}s elapsed</span>
        <button type="button" className="btn-stop btn-run-sm" onClick={onStop}>
          <Square size={11} /> Stop
        </button>
      </div>
    </div>
  );
}
