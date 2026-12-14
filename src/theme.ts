/* Thème sombre (l'attribut data-theme est posé par theme.ts) et écrans Dictionnaire / Progrès / Révision. */
:root[data-theme='dark'] {
  --bg: #14161a;
  --surface: #1d2026;
  --surface-2: #262a33;
  --lavande: #2e2850;
  --violet: #a283ff;
  --violet-fonce: #8b66f5;
  --bleu: #6aa9ff;
  --text: #f1eff8;
  --muted: #a7a2bb;
  --line: #333743;
  --ombre: none;
  --vert-pale: #143a2e;
  --vert-texte: #5fe0b4;
  --orange-pale: #3f2f14;
  --orange-texte: #ffc773;
  --rose-pale: #44202f;
  --rose-texte: #ff9cc0;
  --bleu-pale: #1b2e4a;
  color-scheme: dark;
}
:root[data-theme='dark'] button.primaire,
:root[data-theme='dark'] .segments button.actif,
:root[data-theme='dark'] .filtres button.actif { color: #14161a; }
:root[data-theme='dark'] .carte-langue { background: var(--surface); border-color: var(--line); }

/* choix de la langue */
.langues-puces { display: flex; gap: 8px; overflow-x: auto; margin: 10px 0; }
.langues-puces button { padding: 8px 14px; font-size: 14px; white-space: nowrap; background: var(--surface-2); color: var(--muted); }
.langues-puces button.actif { background: var(--lavande); color: var(--violet); box-shadow: inset 0 0 0 2px var(--violet); }

/* révision */
.du-jour { text-align: center; margin-top: 8px; }
.du-jour .score { line-height: 1.1; }
.quitter { align-self: flex-start; font-size: 14px; }
.liste-ratees { width: 100%; text-align: left; margin: 12px 0; }
.ratee { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--line); }

/* dictionnaire */
.lettre { font-size: 13px; font-weight: 800; color: var(--violet); margin: 16px 0 4px; border-bottom: 2px solid var(--line); }
.entree { border-bottom: 1px solid var(--line); }
.entree > button {
  width: 100%; display: flex; align-items: center; gap: 10px; text-align: left;
  background: none; color: var(--text); border-radius: 0; padding: 10px 0;
}
.entree .mot-aff, .entree .terme { flex: 1; min-width: 0; }
.entree .trad { flex: 1; min-width: 0; text-align: right; color: var(--violet); }
.entree .detail { padding: 0 0 12px; }
.point { width: 10px; height: 10px; border-radius: 50%; flex: none; background: var(--line); }
.point.maitrise { background: var(--vert); }
.point.en-cours { background: var(--orange); }
.point.a-travailler { background: var(--rose); }

/* progrès */
.tuiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 8px; }
.tuile { text-align: center; padding: 12px 6px; }
.tuile strong { display: block; font-size: 24px; color: var(--violet); line-height: 1.2; }
.tuile span { font-size: 12px; color: var(--muted); }
.suggestion { display: flex; gap: 12px; align-items: flex-start; margin-bottom: 10px; padding: 12px; }
.suggestion .corps { flex: 1; min-width: 0; }
.suggestion button { margin-top: 8px; padding: 8px 14px; font-size: 14px; }
.ligne-stat { padding: 10px 0; border-bottom: 1px solid var(--line); }
.ligne-stat .tete { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.jauge { height: 6px; border-radius: 99px; background: var(--surface-2); overflow: hidden; margin: 6px 0 4px; }
.jauge > span { display: block; height: 100%; background: var(--violet); }
.puce.rouge { background: var(--rose-pale); color: var(--rose-texte); }
.puce.gris { background: var(--surface-2); color: var(--muted); }
button.ligne-lecon { width: 100%; text-align: left; background: none; color: var(--text); border-radius: 0; }
