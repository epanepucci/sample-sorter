import type { Dataset } from '../types';
import type { ValidationResult } from '../validation';
import { findColumn } from '../types';

interface Props {
  dataset: Dataset;
  validation: ValidationResult;
  onJump: (rowId: string) => void;
  onClose: () => void;
}

const MAX_SHOWN = 500;

export function IssueList({ dataset, validation, onJump, onClose }: Props) {
  const sampleCol = findColumn(dataset.columns, 'sample acronym');
  const rowNo = new Map(dataset.rows.map((r, i) => [r.id, i]));
  const shown = validation.issues.slice(0, MAX_SHOWN);

  return (
    <div className="issue-list" role="dialog" aria-label="Validation issues">
      <div className="issue-list__head">
        <strong>
          {validation.errorCount} error{validation.errorCount === 1 ? '' : 's'} · {validation.warningCount} warning
          {validation.warningCount === 1 ? '' : 's'}
        </strong>
        <button type="button" className="link-button" onClick={onClose}>
          Close
        </button>
      </div>
      <ul>
        {shown.map((i, k) => {
          const idx = rowNo.get(i.rowId)!;
          const label = (sampleCol >= 0 && dataset.rows[idx].values[sampleCol]) || `Row ${idx + 1}`;
          return (
            <li key={k}>
              <button type="button" onClick={() => onJump(i.rowId)}>
                <span className={`dot dot--${i.severity}`} aria-label={i.severity} />
                <span className="issue-list__where">
                  {label} · {dataset.columns[i.column]}
                </span>
                <span className="issue-list__msg">{i.message}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {validation.issues.length > MAX_SHOWN && (
        <p className="issue-list__more">…and {validation.issues.length - MAX_SHOWN} more. Use "Issues only" to filter the table.</p>
      )}
    </div>
  );
}
