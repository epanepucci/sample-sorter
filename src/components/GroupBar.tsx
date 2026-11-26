import { GROUP_FIELDS, type GroupFieldId } from '../types';

interface Props {
  groupBy: GroupFieldId[];
  available: ReadonlySet<GroupFieldId>;
  onChange: (groupBy: GroupFieldId[]) => void;
}

/** Toggle chips; the order in which fields are switched on defines the nesting order. */
export function GroupBar({ groupBy, available, onChange }: Props) {
  const toggle = (id: GroupFieldId) =>
    onChange(groupBy.includes(id) ? groupBy.filter((g) => g !== id) : [...groupBy, id]);

  return (
    <div className="group-bar">
      <span className="group-bar__label">Group by</span>
      {GROUP_FIELDS.map((f) => {
        const pos = groupBy.indexOf(f.id);
        return (
          <button
            key={f.id}
            type="button"
            className={'chip' + (pos >= 0 ? ' chip--on' : '')}
            aria-pressed={pos >= 0}
            disabled={!available.has(f.id)}
            onClick={() => toggle(f.id)}
            title={available.has(f.id) ? undefined : `No "${f.column}" column in this file`}
          >
            {pos >= 0 && <span className="chip__order">{pos + 1}</span>}
            {f.label}
          </button>
        );
      })}
      {groupBy.length > 0 && (
        <button type="button" className="link-button" onClick={() => onChange([])}>
          Clear
        </button>
      )}
    </div>
  );
}
