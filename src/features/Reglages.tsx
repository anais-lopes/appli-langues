import { useState } from 'react';
import { db } from '../db/db';
import { exportBackup, importBackup, parseBackup } from '../db/backup';

/**
 * Sauvegarde manuelle PROVISOIRE (fichier JSON), en attendant la synchro Google Drive.
 * Elle sert de filet de sécurité pendant le développement et pour restaurer ses données.
 */
export function Reglages() {
  const [message, setMessage] = useState<string | null>(null);

  const exporter = async () => {
    const backup = await exportBackup(db);
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const nom = `appli-langues-${new Date().toISOString().slice(0, 10)}.json`;
    const fichier = new File([blob], nom, { type: 'application/json' });
    // iOS : la feuille de partage permet "Enregistrer dans Fichiers"
    if (navigator.canShare?.({ files: [fichier] })) {
      await navigator.share({ files: [fichier] });
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = nom;
      a.click();
      URL.revokeObjectURL(a.href);
    }
  };

  const importer = async (f: File | undefined) => {
    if (!f) return;
    try {
      const backup = parseBackup(JSON.parse(await f.text()));
      const r = await importBackup(db, backup);
      setMessage(`Import terminé : ${r.ajoutes} ajouté(s), ${r.misAJour} mis à jour.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="carte-ui">
      <h2>Données</h2>
      <p className="muted">
        La synchronisation Google Drive arrive à l'étape suivante. En attendant, tu peux exporter
        et importer un fichier de sauvegarde.
      </p>
      <div className="rangee">
        <button onClick={exporter}>Exporter</button>
        <label className="bouton">
          Importer
          <input type="file" accept="application/json" hidden onChange={(e) => importer(e.target.files?.[0])} />
        </label>
      </div>
      {message && <p>{message}</p>}
    </section>
  );
}
