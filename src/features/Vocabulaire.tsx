import { useMemo, useState } from 'react';
import type { Pack } from '../content/schema';
import { Mot } from '../ui/Mot';

export function Vocabulaire({ packs }: { packs: Pack[] }) {
  const [q, setQ] = useState('');
  const mots = useMemo(() => packs.flatMap((p) => p.vocabulaire), [packs]);
  const terme = q.trim().toLowerCase();
  const filtres = terme
    ? mots.filter((m) =>
        [m.cible, m.ecriture ?? '', m.fr, m.translit ?? ''].some((t) => t.toLowerCase().includes(terme)),
      )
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
          <Mot m={m} />
          {m.translit && <span className="translit">{m.translit}</span>}
          <span className="fr">{m.fr}</span>
          {m.note && <span className="muted">{m.note}</span>}
          {m.exemple && (
            <span className="muted">
              <Mot m={m.exemple} /> — {m.exemple.fr}
            </span>
          )}
        </div>
      ))}
    </>
  );
}
