import { useEffect, useState } from 'react';
import { db } from '../db/db';
import { exportBackup, importBackup, parseBackup } from '../db/backup';
import { useTheme, type Theme } from '../theme';
import { chercherMiseAJour, reinitialiserCacheAppli, VERSION_APPLI } from '../miseAJour';
import { driveConfigure, etatSynchro, prechargerGoogle, synchroniser } from '../sync/googleDrive';

function ilYA(ms: number): string {
  const s = Math.round((Date.now() - ms) / 1000);
  const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
  if (s < 60) return 'à l\'instant';
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  return rtf.format(-Math.round(s / 86400), 'day');
}

const THEMES: { code: Theme; nom: string }[] = [
  { code: 'clair', nom: 'Clair' },
  { code: 'sombre', nom: 'Sombre' },
  { code: 'auto', nom: 'Auto' },
];

export function Reglages() {
  const { theme, definir } = useTheme();
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [etat, setEtat] = useState(etatSynchro());
  const [mdp, setMdp] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [majEnCours, setMajEnCours] = useState(false);

  useEffect(() => {
    prechargerGoogle();
  }, []);

  // tant qu'aucune synchro n'a réussi sur cet appareil, on demande de confirmer le mot de passe
  const premiere = etat === null;

  const sync = async () => {
    setMessage(null);
    if (mdp.length < 8) {
      setMessage({ texte: 'Le mot de passe doit contenir au moins 8 caractères.', erreur: true });
      return;
    }
    if (premiere && mdp !== confirmation) {
      setMessage({ texte: 'Les deux mots de passe ne sont pas identiques.', erreur: true });
      return;
    }
    setEnCours(true);
    try {
      const r = await synchroniser(db, mdp);
      setEtat(etatSynchro());
      setMdp('');
      setConfirmation('');
      setMessage({
      texte: `Synchronisation terminée : ${r.envoyes} élément(s) envoyé(s) sur le Drive. Depuis le Drive : ${r.ajoutes} ajouté(s), ${r.misAJour} mis à jour.`,        erreur: false,
      });
    } catch (e) {
      setMessage({ texte: e instanceof Error ? e.message : String(e), erreur: true });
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
      const r = await importBackup(db, parseBackup(JSON.parse(await f.text())));
      setMessage({ texte: `Import terminé : ${r.ajoutes} ajouté(s), ${r.misAJour} mis à jour.`, erreur: false });
    } catch (e) {
      setMessage({ texte: e instanceof Error ? e.message : String(e), erreur: true });
    }
  };

  return (
    <>
      <h2>Apparence</h2>
      <div className="segments">
        {THEMES.map((t) => (
          <button key={t.code} type="button" aria-pressed={theme === t.code} className={theme === t.code ? 'actif' : ''} onClick={() => definir(t.code)}>
            {t.nom}
          </button>
        ))}
      </div>

      <h2>Sauvegarde</h2>

      <section className="carte-ui">
        <strong>Google Drive (chiffré)</strong>

        {driveConfigure() ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sync();
            }}
          >
            <p className="muted">
              Tes données sont chiffrées avec ton mot de passe avant l'envoi, dans un dossier caché de
              ton Drive : le fichier n'apparaît pas dans « Mon Drive » et personne ne peut le lire sans
              le mot de passe.
            </p>

            <div className="carte-ui" style={{ background: 'var(--surface-2)', boxShadow: 'none' }}>
              <div><strong>Dernière synchronisation</strong></div>
              {etat ? (
                <>
                  <div>{new Date(etat.date).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })}</div>
                  <div className="muted">
                  {ilYA(etat.date)} · {etat.envoyes ?? '?'} envoyé(s) · {etat.ajoutes} ajouté(s), {etat.misAJour} mis à jour                  </div>
                </>
              ) : (
                <div className="muted">Jamais synchronisé sur cet appareil.</div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
              <input
                className="recherche"
                type="password"
                placeholder="Mot de passe (8 caractères minimum)"
                autoComplete={premiere ? 'new-password' : 'current-password'}
                value={mdp}
                onChange={(e) => setMdp(e.target.value)}
              />
              {premiere && (
                <input
                  className="recherche"
                  type="password"
                  placeholder="Confirmer le mot de passe"
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                />
              )}
              <button className="primaire large" type="submit" disabled={enCours}>
                {enCours ? 'Synchronisation…' : 'Sauvegarder sur le Drive'}
              </button>
            </div>

            <p className="muted">
              ⚠️ Le mot de passe n'est enregistré nulle part et ne peut pas être récupéré : si tu
              l'oublies, les données du Drive sont perdues. Utilise le même mot de passe sur tous tes
              appareils.
            </p>
          </form>
        ) : (
          <p className="muted">
            Google Drive n'est pas encore configuré : il manque l'identifiant client Google
            (voir « Synchronisation Google Drive » dans le README).
          </p>
        )}
      </section>

      <section className="carte-ui" style={{ marginTop: 12 }}>
        <strong>Fichier de sauvegarde</strong>
        <p className="muted">
          Export/import manuel d'un fichier JSON. Attention : ce fichier n'est pas chiffré, garde-le
          dans un endroit privé.
        </p>
        <div className="rangee">
          <button onClick={exporter}>Exporter</button>
          <label className="bouton">
            Importer
            <input type="file" accept="application/json" hidden onChange={(e) => importer(e.target.files?.[0])} />
          </label>
        </div>
      </section>

      <section className="carte-ui" style={{ marginTop: 12 }}>
        <strong>Mises à jour</strong>
        <p className="muted">
          Version installée : {new Date(VERSION_APPLI.date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
          {VERSION_APPLI.commit !== 'local' && ` (${VERSION_APPLI.commit})`}. L'appli cherche seule une nouvelle version à
          chaque retour au premier plan.
        </p>
        <div className="rangee">
          <button
            disabled={majEnCours}
            onClick={async () => {
              setMajEnCours(true);
              const r = await chercherMiseAJour();
              setMajEnCours(false);
              setMessage({
                texte:
                  r === 'nouvelle-version'
                    ? 'Nouvelle version trouvée : l\'appli va se recharger.'
                    : r === 'a-jour'
                      ? 'Tu as déjà la dernière version.'
                      : r === 'hors-ligne'
                        ? 'Pas de connexion : impossible de vérifier.'
                        : 'La vérification n\'est pas disponible pour l\'instant, réessaie dans quelques secondes.',
                erreur: r === 'hors-ligne' || r === 'indisponible',
              });
            }}
          >
            {majEnCours ? 'Vérification…' : 'Rechercher une mise à jour'}
          </button>
          <button
            onClick={() => {
              if (window.confirm('Recharger l\'appli depuis Internet ? Tes données ne sont pas touchées.')) void reinitialiserCacheAppli();
            }}
          >
            Forcer le rechargement
          </button>
        </div>
      </section>

      {message && (
        <p role="status" className={message.erreur ? 'alerte' : ''} style={{ marginTop: 12 }}>
          {message.texte}
        </p>
      )}
    </>
  );
}
