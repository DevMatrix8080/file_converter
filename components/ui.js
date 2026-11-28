'use client';
import { useId, useState } from 'react';
import { CloudUpload } from 'lucide-react';

const matches = (file, accept) =>
  !accept ||
  accept.split(',').some((a) => {
    a = a.trim().toLowerCase();
    return a.startsWith('.') ? file.name.toLowerCase().endsWith(a) : a.endsWith('/*') ? file.type.startsWith(a.slice(0, -1)) : file.type === a;
  });

export function Dropzone({ accept, multiple = true, onFiles, title, hint, icon: Icon = CloudUpload }) {
  const [over, setOver] = useState(false);
  const pick = (list) => {
    const files = [...list].filter((f) => matches(f, accept));
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };
  return (
    <label
      className={`drop ${over ? 'over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files); }}
    >
      <input type="file" accept={accept} multiple={multiple} onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      <span className="drop-icon"><Icon size={24} strokeWidth={1.5} /></span>
      <strong>{title}</strong>
      <small>{hint}</small>
    </label>
  );
}

export function Field({ label, children, wide }) {
  const id = useId();
  return (
    <div className={`field ${wide ? 'wide' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

export function Select({ label, value, onChange, options }) {
  return (
    <Field label={label}>
      {(id) => (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      )}
    </Field>
  );
}

export function NumberInput({ label, value, onChange, ...rest }) {
  return (
    <Field label={label}>
      {(id) => <input id={id} type="number" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />}
    </Field>
  );
}

export function Seg({ value, onChange, options, label }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l, hint, Icon]) => (
        <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)} title={hint}>
          {Icon && <Icon size={16} strokeWidth={1.5} />}{l}
        </button>
      ))}
    </div>
  );
}
