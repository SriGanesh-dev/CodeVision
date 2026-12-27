import type { Variable } from '../../types/execution';

interface VariablesPanelProps {
  variables: Variable[];
  previousVariableMap: Map<string, string>;
  hasPreviousStep: boolean;
  hasSteps: boolean;
  currentStep: number;
}

export default function VariablesPanel({
  variables,
  previousVariableMap,
  hasPreviousStep,
  hasSteps,
  currentStep,
}: VariablesPanelProps) {
  return (
    <div className="vars-card">
      <div className="stage-header">
        <div className="stage-title">
          <span>Variables</span>
          {variables.length > 0 && <span className="count-pill">{variables.length}</span>}
        </div>
        <span className="meta-muted">
          {hasSteps ? 'Changed values highlighted' : 'Live watch'}
        </span>
      </div>

      <div className="vars-body">
        {variables.length > 0 ? (
          <div className="vars-grid">
            {variables.map((variable) => {
              const key = `${variable.scopeId ?? ''}:${variable.name}`;
              const currentVal = String(variable.value);
              const prevVal = previousVariableMap.get(key);
              const hasChanged =
                hasPreviousStep && prevVal !== undefined && prevVal !== currentVal;
              const isNew = hasPreviousStep && prevVal === undefined;

              return (
                <div
                  className={`var-tile${hasChanged ? ' var-changed' : ''}${isNew ? ' var-new' : ''}`}
                  key={`${key}-${currentStep}`}
                >
                  <div className="var-tile-top">
                    <strong className="var-name">{variable.name}</strong>
                    <span className="var-type">{variable.type}</span>
                  </div>
                  <code className="var-value">{currentVal}</code>
                  {hasChanged && (
                    <div className="var-delta">
                      <span>was</span> <code>{prevVal}</code>
                    </div>
                  )}
                </div>
              );
            })}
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
