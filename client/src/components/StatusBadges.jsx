import { useDemo } from '../app/DemoContext.jsx';

export function SourceBadge() {
  const { foodStatus } = useDemo();
  if (!foodStatus) return null;
  const label = foodStatus.shortSourceLabel || 'Simulator';
  const variant =
    foodStatus.sourceMode === 'live'
      ? 'badge-positive'
      : foodStatus.sourceMode === 'staging'
      ? 'badge-warning'
      : 'badge-neutral';

  return (
    <span className={`badge ${variant}`} title={foodStatus.sourceLabel}>
      {label}
    </span>
  );
}

export function VegMark({ isVeg }) {
  if (isVeg === true) {
    return (
      <span className="veg-mark">
        <span className="veg-square" aria-hidden="true" />
        Veg
      </span>
    );
  }
  if (isVeg === false) {
    return (
      <span className="veg-mark" style={{ color: 'var(--danger)' }}>
        <span className="nonveg-square" aria-hidden="true" />
        Non-veg
      </span>
    );
  }
  return <span className="badge badge-warning">Diet unverified</span>;
}
