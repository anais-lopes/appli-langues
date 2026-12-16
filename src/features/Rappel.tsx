import { useState } from 'react';
import { fichierRappel } from '../rappel';

export function Rappel() {
  const [heure, setHeure] = useState('19:00');

  const ajouter = async () => {
    const texte = fichierRappel(heure, new URL(import.meta.env.BASE_URL, window.location.href).href);
    const fichier = new File([texte], 'revisions.ics', { type: 'text/calendar' });
    if (navigator.canShare?.({ files: [fichier] })) {
      await navigator.share({ files: [fichier] }).catch(() => undefined); // partage annulé
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(fichier);
      a.download = fichier.name;
      a.click();
      URL.revokeObjectURL(a.href);
    }
  };

  return (
    <section className="carte-ui" style={{ marginTop: 20 }}>
      <strong>Rappel de révision</strong>
      <p className="muted">Ajoute à ton calendrier un rappel chaque jour à l'heure choisie.</p>
      <div className="rangee">
        <input className="recherche heure" type="time" aria-label="Heure du rappel" value={heure} onChange={(e) => setHeure(e.target.value)} />
        <button type="button" disabled={!heure} onClick={() => void ajouter()}>Ajouter au calendrier</button>
      </div>
    </section>
  );
}
