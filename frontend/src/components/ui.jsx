
const STATUS_CLASS = {
  'In Store': 'st-store', 'With Staff': 'st-staff', Installed: 'st-site', 'Under Repair': 'st-repair', Scrapped: 'st-scrap',
};

export const Chip = ({ children, cls = '' }) => <span className={`chip ${cls}`}>{children}</span>;
export const StatusChip = ({ status }) => <Chip cls={STATUS_CLASS[status]}>{status}</Chip>;
export const CondChip = ({ condition }) => (
  <Chip cls={condition === 'Working' ? 'c-ok' : condition === 'Faulty' ? 'c-bad' : 'c-scrap'}>{condition}</Chip>
);
export const Zero = () => <span className="zero">0</span>;

export function Field({ label, hint, children }) {
  return (
    <label>
      {label}
      {children}
      {hint && <div className="hint">{hint}</div>}
    </label>
  );
}

// options: ['value', ...] or [['value', 'Label'], ...]
export function Select({ name, options, defaultValue, ...rest }) {
  return (
    <select name={name} {...('value' in rest ? {} : { defaultValue: defaultValue ?? '' })} {...rest}>
      {options.map(o => {
        const [v, l] = Array.isArray(o) ? o : [o, o];
        return <option key={v} value={v}>{l}</option>;
      })}
    </select>
  );
}

// Placeholder shapes while data loads (the screen-reader text says what is happening).
export const Loading = () => (
  <div className="skeleton" role="status">
    <span className="visually-hidden">Loading…</span>
    <div className="sk sk-title" />
    <div className="sk-row"><div className="sk sk-block" /><div className="sk sk-block" /><div className="sk sk-block" /></div>
    <div className="sk sk-line" /><div className="sk sk-line" /><div className="sk sk-line short" />
  </div>
);
export const ErrorBox = ({ error }) => <div className="error-box">{error.message || String(error)}</div>;

// Renders loading / error states, otherwise children(data).
export function Loaded({ state, children }) {
  if (state.error) return <ErrorBox error={state.error} />;
  if (state.loading && !state.data) return <Loading />;
  return children(state.data);
}

export function PageHead({ title, children, back }) {
  return (
    <div className="page-head">
      {back}
      <h1>{title}</h1>
      {children}
    </div>
  );
}
