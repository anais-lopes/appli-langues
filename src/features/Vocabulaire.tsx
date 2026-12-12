import { useMemo, useState } from 'react';
import type { Pack } from '../content/schema';

export function Vocabulaire({ packs }: { packs: Pack[] }) {
  const [q, setQ] = useState('');
  const mots = useMemo(() => packs.flatMap((p) => p.vocabulaire), [packs]);
  const terme = q.trim().toLowerCase();
  const filtres = terme
    ? mots.filter((m) => [m.cible, m.fr, m.translit ?? ''].some((t) => t.toLowerCase().includes(terme)))
    : mots;

  return (
    <>
      <input
        className="recherche"
        type="search"
        placeholder="Rechercher un mot ou une expression…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {filtres.length === 0 && <p className="muted">Aucun résultat.</p>}
      {filtres.map((m) => (
        <div key={m.id} className="carte-ui mot">
          <span className="cible">{m.cible}</span>
          {m.translit && <span className="translit">{m.translit}</span>}
          <span className="fr">{m.fr}</span>
          {m.exemple && <span className="muted">{m.exemple.cible} — {m.exemple.fr}</span>}
        </div>
      ))}
    </>
  );
}
