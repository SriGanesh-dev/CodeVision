import { useState } from 'react';
import { ChevronDown, ChevronRight, Copy, Layers } from 'lucide-react';
import { toast } from 'sonner';
import type { Variable } from '../../types/execution';

interface VariablesPanelProps {
  variables: Variable[];
  previousVariableMap: Map<string, string>;
  hasPreviousStep: boolean;
  hasSteps: boolean;
  currentStep: number;
}

type ParsedCollection =
  | { kind: 'array'; items: unknown[] }
  | { kind: 'object'; entries: Array<[string, unknown]> }
  | { kind: 'scalar'; text: string };

function parseStructuredValue(raw: string): ParsedCollection {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}'))
  ) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return { kind: 'array', items: parsed };
      }
      if (typeof parsed === 'object' && parsed !== null) {
        return { kind: 'object', entries: Object.entries(parsed as Record<string, unknown>) };
      }
    } catch {
      // Fall back to scalar string display
    }
  }
  return { kind: 'scalar', text: raw };
}

function getTileSpanClass(parsed: ParsedCollection, rawLen: number): string {
  if (parsed.kind === 'array') {
    if (parsed.items.length >= 6 || rawLen > 52) return 'var-span-full';
    if (parsed.items.length >= 3 || rawLen > 24) return 'var-span-wide';
    return '';
  }
  if (parsed.kind === 'object') {
    if (parsed.entries.length >= 4 || rawLen > 56) return 'var-span-full';
    return 'var-span-wide';
  }
  if (rawLen > 48) return 'var-span-full';
  if (rawLen > 22) return 'var-span-wide';
  return '';
}

function friendlyTypeLabel(rawType: string, parsed: ParsedCollection, rawValue: string): string {
  if (parsed.kind === 'array') return 'List';
  if (parsed.kind === 'object') return 'Map';
  if (rawValue === 'true' || rawValue === 'false' || rawValue === 'True' || rawValue === 'False') {
    return 'Boolean';
  }
  if (rawValue === 'null' || rawValue === 'None' || rawValue === 'undefined') return 'Null';
  const t = rawType.toLowerCase();
  if (t === 'int' || t === 'float' || t === 'double' || t === 'number') return 'Number';
  if (t === 'str' || t === 'string' || t === 'char') return 'Text';
  if (t === 'bool' || t === 'boolean') return 'Boolean';
  return rawType;
}

function formatPreviewItem(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export default function VariablesPanel({
  variables,
  previousVariableMap,
  hasPreviousStep,
  hasSteps,
  currentStep,
}: VariablesPanelProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const scalars = variables.filter((v) => parseStructuredValue(String(v.value)).kind === 'scalar');
  const structured = variables.filter((v) => parseStructuredValue(String(v.value)).kind !== 'scalar');

  const handleCopy = async (name: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Copied ${name}`, { duration: 1400 });
    } catch {
      toast.error('Clipboard unavailable');
    }
  };

  const renderTile = (variable: Variable) => {
    const key = `${variable.scopeId ?? ''}:${variable.name}`;
    const currentVal = String(variable.value);
    const prevVal = previousVariableMap.get(key);
    const hasChanged = hasPreviousStep && prevVal !== undefined && prevVal !== currentVal;
    const isNew = hasPreviousStep && prevVal === undefined;

    const parsed = parseStructuredValue(currentVal);
    const spanClass = getTileSpanClass(parsed, currentVal.length);
    const isCollapsed = Boolean(collapsed[key]);
    const isExpandable =
      (parsed.kind === 'array' && parsed.items.length > 0) ||
      (parsed.kind === 'object' && parsed.entries.length > 0);

    return (
      <div
        className={`var-tile ${spanClass}${hasChanged ? ' var-changed' : ''}${isNew ? ' var-new' : ''}`}
        key={`${key}-${currentStep}`}
      >
        <div className="var-tile-top">
          <div className="var-tile-identity">
            {isExpandable && (
              <button
                type="button"
                className="var-collapse-btn"
                aria-label={isCollapsed ? `Expand ${variable.name}` : `Collapse ${variable.name}`}
                onClick={() => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }))}
              >
                {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              </button>
            )}
            <strong className="var-name">{variable.name}</strong>
            {parsed.kind === 'array' && (
              <span className="var-length-pill">len {parsed.items.length}</span>
            )}
            {parsed.kind === 'object' && (
              <span className="var-length-pill">{parsed.entries.length} keys</span>
            )}
            {parsed.kind === 'scalar' && currentVal.length > 12 && (
              <span className="var-length-pill">{currentVal.length} ch</span>
            )}
          </div>

          <div className="var-tile-actions">
            <span className="var-type">{friendlyTypeLabel(variable.type, parsed, currentVal)}</span>
            <button
              type="button"
              className="var-copy-btn"
              title={`Copy ${variable.name}`}
              aria-label={`Copy ${variable.name}`}
              onClick={() => void handleCopy(variable.name, currentVal)}
            >
              <Copy size={11} />
            </button>
          </div>
        </div>

        {!isCollapsed && (
          <>
            {parsed.kind === 'array' ? (
              parsed.items.length === 0 ? (
                <code className="var-value var-empty-collection">[ ] empty</code>
              ) : (
                <div className="var-array-chips">
                  {parsed.items.map((item, idx) => (
                    <div className="var-chip" key={idx}>
                      <span className="var-chip-idx">{idx}</span>
                      <code className="var-chip-val">{formatPreviewItem(item)}</code>
                    </div>
                  ))}
                </div>
              )
            ) : parsed.kind === 'object' ? (
              parsed.entries.length === 0 ? (
                <code className="var-value var-empty-collection">{'{ }'} empty</code>
              ) : (
                <div className="var-object-rows">
                  {parsed.entries.map(([k, v]) => (
                    <div className="var-obj-row" key={k}>
                      <code className="var-obj-key">{k}</code>
                      <span className="var-obj-sep">→</span>
                      <code className="var-obj-val">{formatPreviewItem(v)}</code>
                    </div>
                  ))}
                </div>
              )
            ) : currentVal === 'true' || currentVal === 'True' ? (
              <span className="var-bool-pill bool-true">✓ {currentVal}</span>
            ) : currentVal === 'false' || currentVal === 'False' ? (
              <span className="var-bool-pill bool-false">✕ {currentVal}</span>
            ) : currentVal === 'null' || currentVal === 'None' ? (
              <span className="var-null-pill">{currentVal}</span>
            ) : (
              <code className="var-value var-value-wrap">{currentVal}</code>
            )}
          </>
        )}

        {hasChanged && (
          <div className="var-delta">
            <span>was</span> <code>{prevVal.length > 44 ? `${prevVal.slice(0, 44)}…` : prevVal}</code>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="vars-card">
      <div className="stage-header">
        <div className="stage-title">
          <Layers size={14} />
          <span>Variables</span>
          {variables.length > 0 && <span className="count-pill">{variables.length}</span>}
        </div>
        <span className="meta-muted">
          {hasSteps ? 'Auto-sized · changed values highlighted' : 'Live watch'}
        </span>
      </div>

      <div className="vars-body">
        {variables.length > 0 ? (
          <div className="vars-sections">
            {scalars.length > 0 && (
              <div className="vars-group">
                {structured.length > 0 && <span className="vars-group-label">Scalars</span>}
                <div className="vars-grid-adaptive">{scalars.map(renderTile)}</div>
              </div>
            )}
            {structured.length > 0 && (
              <div className="vars-group">
                {scalars.length > 0 && (
                  <span className="vars-group-label">Collections &amp; Structures</span>
                )}
                <div className="vars-grid-adaptive">{structured.map(renderTile)}</div>
              </div>
            )}
          </div>
        ) : (
          <p className="vars-empty">
            {hasSteps
              ? 'No variables in scope on this step.'
              : 'Variables will appear here during execution.'}
          </p>
        )}
      </div>
    </div>
  );
}
