import type { Option } from '../content/lecon';

export interface MotAffichable {
  cible: string;
  ecriture?: string;
}

/** Affiche un mot : écriture arabe en grand (de droite à gauche) + translittération dessous. */
export function Mot({ m, grand = false }: { m: MotAffichable; grand?: boolean }) {
  if (!m.ecriture) {
    return <span className={`mot-aff ${grand ? 'grand' : ''}`}><span className="latin">{m.cible}</span></span>;
  }
  return (
    <span className={`mot-aff ${grand ? 'grand' : ''}`}>
      <span className="ar" dir="rtl" lang="ar">{m.ecriture}</span>
      <span className="translit">{m.cible}</span>
    </span>
  );
}

/** Une option d'exercice : texte simple ou mot avec écriture arabe. */
export function OptionAff({ o }: { o: Option }) {
  return typeof o === 'string' ? <span>{o}</span> : <Mot m={o} />;
}

export const texteOption = (o: Option): string => (typeof o === 'string' ? o : o.cible);
