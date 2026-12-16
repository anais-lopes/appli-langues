/**
 * Rappel quotidien via le calendrier du téléphone : sans serveur, l'appli ne peut pas
 * envoyer de notification quand elle est fermée, mais le calendrier, lui, le peut.
 */
export function fichierRappel(heure: string, url: string, maintenant = new Date()): string {
  const deux = (n: number) => String(n).padStart(2, '0');
  const [h, m] = heure.split(':').map(Number);
  const jour = `${maintenant.getFullYear()}${deux(maintenant.getMonth() + 1)}${deux(maintenant.getDate())}`;
  const horodatage = maintenant.toISOString().replace(/[-:]|\.\d{3}/g, '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//appli-langues//rappel//FR',
    'BEGIN:VEVENT',
    'UID:revisions@appli-langues',
    `DTSTAMP:${horodatage}`,
    `DTSTART:${jour}T${deux(h)}${deux(m)}00`,
    'DURATION:PT15M',
    'RRULE:FREQ=DAILY',
    'SUMMARY:Révisions de langues',
    `DESCRIPTION:Ouvre l'appli Langues pour tes révisions : ${url}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Révisions de langues',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
