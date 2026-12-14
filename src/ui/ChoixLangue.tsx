import type { Langue } from '../db/schema';
import { LANGUES } from '../langues';

export function ChoixLangue({ langue, onChange }: { langue: Langue; onChange: (l: Langue) => void }) {
  return (
    <div className="langues-puces">
      {LANGUES.map((l) => (
        <button key={l.code} type="button" aria-pressed={l.code === langue} className={l.code === langue ? 'actif' : ''} onClick={() => onChange(l.code)}>
          {l.nom}
        </button>
      ))}
    </div>
  );
}
