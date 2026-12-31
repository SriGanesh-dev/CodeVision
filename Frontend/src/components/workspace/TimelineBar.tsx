import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import type { StepOperationBadge } from '../../types/execution';

interface TimelineBarProps {
  totalSteps: number;
  currentStep: number;
  activeLine?: number;
  operationBadge?: StepOperationBadge;
  isPlaying: boolean;
  playbackDelay: number;
  onFirst: () => void;
  onPrevious: () => void;
  onPlayPause: () => void;
  onNext: () => void;
  onLast: () => void;
  onScrub: (stepIndex: number) => void;
  onSpeedChange: (delay: number) => void;
}

export default function TimelineBar({
  totalSteps,
  currentStep,
  activeLine,
  operationBadge,
  isPlaying,
  playbackDelay,
  onFirst,
  onPrevious,
  onPlayPause,
  onNext,
  onLast,
  onScrub,
  onSpeedChange,
}: TimelineBarProps) {
  return (
    <footer className="timeline-bar" aria-label="Execution animation controls">
      <div className="timeline-btn-group">
        <button
          type="button"
          className="tl-btn"
          onClick={onFirst}
          disabled={totalSteps === 0 || currentStep === 0}
          aria-label="Go to first step"
          title="First step (Home)"
        >
          <SkipBack size={14} />
        </button>
        <button
          type="button"
          className="tl-btn"
          onClick={onPrevious}
          disabled={totalSteps === 0 || currentStep === 0}
          aria-label="Previous step"
          title="Previous step (←)"
        >
          <ChevronLeft size={15} />
        </button>
        <button
          type="button"
          className={`tl-btn tl-btn-play${isPlaying ? ' is-playing' : ''}`}
          onClick={onPlayPause}
          disabled={totalSteps === 0}
          aria-label={isPlaying ? 'Pause trace playback' : 'Play trace'}
          title="Play / Pause (Space)"
        >
          {isPlaying ? (
            <>
              <Pause size={13} /> Pause
            </>
          ) : (
            <>
              <Play size={13} /> Play
            </>
          )}
        </button>
        <button
          type="button"
          className="tl-btn"
          onClick={onNext}
          disabled={totalSteps === 0 || currentStep === totalSteps - 1}
          aria-label="Next step"
          title="Next step (→)"
        >
          <ChevronRight size={15} />
        </button>
        <button
          type="button"
          className="tl-btn"
          onClick={onLast}
          disabled={totalSteps === 0 || currentStep === totalSteps - 1}
          aria-label="Go to last step"
          title="Last step (End)"
        >
          <SkipForward size={14} />
        </button>
      </div>

      <div className="timeline-scrubber">
        <input
          type="range"
          className="scrubber-input"
          aria-label="Scrub execution step"
          min={0}
          max={Math.max(totalSteps - 1, 0)}
          value={totalSteps > 0 ? currentStep : 0}
          disabled={totalSteps <= 1}
          onChange={(event) => onScrub(Number(event.target.value))}
        />
        <div className="scrubber-labels">
          <span className="step-readout">
            {totalSteps > 0 ? (
              <>
                Step <strong>{currentStep + 1}</strong> / {totalSteps}
              </>
            ) : (
              'No trace yet'
            )}
          </span>
          {activeLine !== undefined && (
            <span className="line-readout">Line {activeLine}</span>
          )}
          {operationBadge && (
            <span className={`step-op-badge badge-${operationBadge.kind}`}>
              {operationBadge.label}
            </span>
          )}
        </div>
      </div>

      <div className="timeline-right">
        <label className="speed-control">
          <span>Speed</span>
          <select
            aria-label="Playback speed"
            value={playbackDelay}
            onChange={(event) => onSpeedChange(Number(event.target.value))}
          >
            <option value={2000}>0.4×</option>
            <option value={1400}>0.6×</option>
            <option value={800}>1×</option>
            <option value={400}>2×</option>
            <option value={200}>4×</option>
          </select>
        </label>
        <span className="shortcut-hint" title="Keyboard shortcuts">
          Space · ←/→
        </span>
      </div>
    </footer>
  );
}
