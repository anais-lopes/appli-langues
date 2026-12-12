import { useState } from 'react';
import { db } from '../db/db';
import { exportBackup, importBackup, parseBackup } from '../db/backup';
import { derniereSynchro, driveConfigure, synchroniser } from '../sync/googleDrive';

export function Reglages() {
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [derniere, setDerniere] = useState<number | null>(derniereSynchro());

  const sync = async () => {
    setEnCours(true);
    setMessage(null);
    try {
      const r = await synchroniser(db);
      setDerniere(derniereSynchro());
      setMessage(`Synchronisation terminée : ${r.ajoutes} ajouté(s), ${r.misAJour} mis à jour depuis le Drive.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setEnCours(false);
    }
  };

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
    <>
      <h2>Données</h2>

      <section className="carte-ui">
        <strong>Google Drive</strong>
        {driveConfigure() ? (
          <>
            <p className="muted">
              Fusionne tes données avec celles de ton Drive, puis les y enregistre. À faire sur chaque
              appareil. {derniere ? `Dernière synchronisation : ${new Date(derniere).toLocaleString('fr-FR')}.` : 'Jamais synchronisé.'}
            </p>
            <button className="primaire large" onClick={sync} disabled={enCours}>
              {enCours ? 'Synchronisation…' : 'Synchroniser maintenant'}
            </button>
          </>
        ) : (
          <p className="muted">
            Google Drive n'est pas encore configuré : il manque l'identifiant client Google
            (voir le README, section « Synchronisation Google Drive »).
          </p>
        )}
      </section>

      <section className="carte-ui" style={{ marginTop: 12 }}>
        <strong>Sauvegarde manuelle</strong>
        <p className="muted">Un fichier JSON, utile comme filet de sécurité en plus du Drive.</p>
        <div className="rangee">
          <button onClick={exporter}>Exporter</button>
          <label className="bouton">
            Importer
            <input type="file" accept="application/json" hidden onChange={(e) => importer(e.target.files?.[0])} />
          </label>
        </div>
      </section>

      {message && <p style={{ marginTop: 12 }}>{message}</p>}
    </>
  );
}
