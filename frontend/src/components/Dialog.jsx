import { useEffect, useRef, useState } from 'react';
import { formData } from '../lib/format.js';

// Modal form. onSubmit receives the form values; throw to show an error and keep it open.
export default function DialogHost({ title, body, onSubmit, submitLabel = 'Save', danger = false, onClose }) {
  const ref = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit(formData(e.currentTarget));
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} onCancel={e => { e.preventDefault(); onClose(); }}>
      <form className="dlg-form" onSubmit={submit}>
        <h2>{title}</h2>
        {body}
        {error && <p className="form-error">{error}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className={`btn ${danger ? 'danger' : 'primary'}`} disabled={busy}>{submitLabel}</button>
        </div>
      </form>
    </dialog>
  );
}
