#!/usr/bin/env python3
"""
Branche des enregistrements audio natifs de Tatoeba sur les leçons de kabyle.

Usage (depuis la racine du dépôt appli-langues) :

    python3 scripts/audio_kab.py              # simulation : écrit seulement le rapport
    python3 scripts/audio_kab.py --apply      # télécharge les mp3 et renseigne le champ `audio`

Ce que fait le script :
  1. télécharge les exports Tatoeba (phrases kabyles + liste des enregistrements audio) ;
  2. cherche, pour chaque `cible` des leçons content/kab/*.json, une phrase Tatoeba IDENTIQUE
     (après normalisation des majuscules, de la ponctuation et des apostrophes) qui a un audio ;
  3. avec --apply : télécharge le mp3 dans public/audio/kab/, met le chemin dans le champ `audio`
     et consigne l'auteur + la licence dans public/audio/kab/CREDITS.json ;
  4. écrit scripts/rapport-audio-kab.md : lignes couvertes, lignes non couvertes et phrases
     Tatoeba proches (à valider à la main, jamais appliquées automatiquement).

Une réplique de plusieurs phrases ("Azul fell-ak! Amek tettiliḍ?") n'a qu'un seul fichier audio dans
l'appli. Avec --concat (nécessite ffmpeg), si CHAQUE phrase a un enregistrement, ils sont mis bout à bout.

Aucune dépendance : bibliothèque standard Python 3.9+.
"""
from __future__ import annotations

import argparse
import bz2
import csv
import difflib
import io
import json
import re
import shutil
import subprocess
import sys
import tarfile
import time
import unicodedata
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content" / "kab"
AUDIO_DIR = ROOT / "public" / "audio" / "kab"
CACHE = ROOT / ".cache" / "tatoeba"
RAPPORT = ROOT / "scripts" / "rapport-audio-kab.md"

URL_PHRASES = "https://downloads.tatoeba.org/exports/per_language/kab/kab_sentences.tsv.bz2"
URL_AUDIO_LISTE = "https://downloads.tatoeba.org/exports/sentences_with_audio.tar.bz2"
URL_AUDIO_FICHIER = "https://tatoeba.org/en/audio/download/{audio_id}"
UA = "appli-langues/1.0 (projet perso d'apprentissage, contact : dépôt GitHub anais-lopes/appli-langues)"


# --------------------------------------------------------------------------- texte

_ALIAS = str.maketrans({"’": "'", "ʼ": "'", "`": "'", "´": "'", "γ": "ɣ", "Ɣ": "ɣ", "ε": "ɛ", "Ɛ": "ɛ"})


def normaliser(texte: str) -> str:
    t = unicodedata.normalize("NFC", texte).translate(_ALIAS).lower()
    t = re.sub(r"[^\w'\- ]", " ", t)  # supprime ponctuation, garde lettres (ɣ, ɛ, ṭ…), ' et -
    return re.sub(r"\s+", " ", t).strip()


def decouper_phrases(texte: str) -> list[str]:
    morceaux = re.split(r"(?<=[.!?…])\s+", texte.strip())
    return [m for m in morceaux if normaliser(m)]


# --------------------------------------------------------------------------- téléchargement

def telecharger(url: str, dest: Path, tentatives: int = 4) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    part = dest.with_name(dest.name + ".part")
    for essai in range(1, tentatives + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=120) as r, open(part, "wb") as f:
                attendu = r.headers.get("Content-Length")
                shutil.copyfileobj(r, f)
            taille = part.stat().st_size
            if taille == 0 or (attendu and taille != int(attendu)):
                raise OSError(f"téléchargement incomplet ({taille} octets sur {attendu})")
            part.replace(dest)  # le fichier final n'apparaît que s'il est complet
            return dest
        except Exception as e:  # noqa: BLE001
            part.unlink(missing_ok=True)
            if essai == tentatives:
                raise SystemExit(f"Échec du téléchargement de {url}\n  -> {e}") from e
            print(f"    tentative {essai} échouée ({e}), nouvel essai…")
            time.sleep(3 * essai)
    raise AssertionError


def lire_phrases(chemin: Path) -> dict[int, str]:
    """kab_sentences.tsv.bz2 : id <TAB> langue <TAB> texte."""
    out: dict[int, str] = {}
    try:
        with bz2.open(chemin, "rt", encoding="utf-8") as f:
            for ligne in f:
                p = ligne.rstrip("\n").split("\t")
                if len(p) >= 3 and p[0].isdigit():
                    out[int(p[0])] = p[2]
    except (EOFError, OSError) as e:
        if chemin.resolve().is_relative_to(CACHE):
            chemin.unlink(missing_ok=True)
        raise SystemExit(f"Fichier corrompu ou incomplet, supprimé : {chemin}\n  -> {e}\nRelance la commande.") from e
    return out


def lire_audios(chemin: Path, ids_kab: set[int]) -> dict[int, dict]:
    """sentences_with_audio : sentence_id, audio_id, username, license, attribution_url (TSV)."""
    out: dict[int, dict] = {}
    with tarfile.open(chemin, "r:bz2") as tar:
        membre = next((m for m in tar.getmembers() if m.isfile() and m.name.endswith((".csv", ".tsv"))), None)
        if membre is None:
            raise SystemExit("Archive audio Tatoeba : aucun fichier .csv/.tsv trouvé dedans.")
        f = io.TextIOWrapper(tar.extractfile(membre), encoding="utf-8", newline="")
        for row in csv.reader(f, delimiter="\t"):
            if len(row) < 2 or not row[0].isdigit() or not row[1].isdigit():
                continue
            sid = int(row[0])
            if sid in ids_kab and sid not in out:
                out[sid] = {
                    "audio_id": int(row[1]),
                    "auteur": row[2] if len(row) > 2 else "",
                    "licence": row[3] if len(row) > 3 else "",
                    "lien": row[4] if len(row) > 4 else "",
                }
    return out


# --------------------------------------------------------------------------- contenu

def parcourir(obj, visiteur):
    """Appelle visiteur(dict) pour chaque objet portant une clé `cible`."""
    if isinstance(obj, dict):
        if isinstance(obj.get("cible"), str):
            visiteur(obj)
        for v in obj.values():
            parcourir(v, visiteur)
    elif isinstance(obj, list):
        for v in obj:
            parcourir(v, visiteur)


def concat_mp3(fichiers: list[Path], sortie: Path) -> None:
    liste = sortie.with_suffix(".txt")
    liste.write_text("".join(f"file '{f.resolve()}'\n" for f in fichiers), encoding="utf-8")
    try:
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(liste),
             "-c:a", "libmp3lame", "-q:a", "4", str(sortie)],
            check=True,
        )
    finally:
        liste.unlink(missing_ok=True)


# --------------------------------------------------------------------------- principal

def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true", help="télécharge les mp3 et modifie les JSON")
    ap.add_argument("--concat", action="store_true", help="assemble les répliques multi-phrases (ffmpeg requis)")
    ap.add_argument("--force", action="store_true", help="remplace un champ `audio` déjà renseigné")
    ap.add_argument("--export", action="store_true",
                    help="écrit scripts/tatoeba-kab-audio.tsv (phrases courtes avec audio) et s'arrête")
    ap.add_argument("--fetch", action="store_true",
                    help="télécharge les mp3 référencés par les leçons (audio/kab/kab-t<id>.mp3) et écrit CREDITS.json")
    ap.add_argument("--seuil", type=float, default=0.85, help="seuil de ressemblance du rapport (0-1)")
    ap.add_argument("--phrases", type=Path, help="kab_sentences.tsv.bz2 déjà téléchargé")
    ap.add_argument("--audios", type=Path, help="sentences_with_audio.tar.bz2 déjà téléchargé")
    args = ap.parse_args()

    if ROOT.name == "" or not (ROOT / "content" / "kab").is_dir():
        raise SystemExit(
            f"Dossier de leçons introuvable : {CONTENT}\n"
            "Le script doit être dans <dépôt>/scripts/audio_kab.py (le dépôt contient content/ et public/)."
        )

    if args.concat and not shutil.which("ffmpeg"):
        raise SystemExit("--concat demande ffmpeg (brew install ffmpeg) ; relance sans --concat sinon.")

    print("1/4 Export Tatoeba (phrases kabyles)…")
    phrases = lire_phrases(args.phrases or telecharger(URL_PHRASES, CACHE / "kab_sentences.tsv.bz2"))
    print(f"    {len(phrases):,} phrases kabyles")

    print("2/4 Liste des enregistrements audio…")
    audios = lire_audios(args.audios or telecharger(URL_AUDIO_LISTE, CACHE / "sentences_with_audio.tar.bz2"),
                         set(phrases))
    print(f"    {len(audios):,} phrases kabyles avec audio")

    if args.export:
        sortie = ROOT / "scripts" / "tatoeba-kab-audio.tsv"
        lignes = sorted(
            (len(phrases[sid]), sid) for sid in audios if len(phrases[sid]) <= 70 and "\t" not in phrases[sid]
        )
        with open(sortie, "w", encoding="utf-8") as f:
            f.write("id\tphrase\tauteur\tlicence\n")
            for _, sid in lignes:
                a = audios[sid]
                f.write(f"{sid}\t{phrases[sid]}\t{a['auteur']}\t{a['licence']}\n")
        print(f"{len(lignes):,} phrases (70 caractères max) écrites dans {sortie.relative_to(ROOT)}")
        return

    if args.fetch:
        refs = sorted({int(m) for p in CONTENT.glob("*.json")
                       for m in re.findall(r"audio/kab/kab-t(\d+)\.mp3", p.read_text(encoding="utf-8"))})
        AUDIO_DIR.mkdir(parents=True, exist_ok=True)
        cred_path = AUDIO_DIR / "CREDITS.json"
        credits = json.loads(cred_path.read_text(encoding="utf-8")) if cred_path.exists() else {}
        ok = ko = 0
        for k, sid in enumerate(refs, 1):
            nom = f"kab-t{sid}.mp3"
            if sid not in audios:
                print(f"    ! phrase #{sid} : pas d'audio dans l'export Tatoeba")
                ko += 1
                continue
            try:
                telecharger(URL_AUDIO_FICHIER.format(audio_id=audios[sid]["audio_id"]), AUDIO_DIR / nom)
            except SystemExit as e:
                print(f"    ! #{sid} : {e}")
                ko += 1
                continue
            credits[nom] = {"tatoeba_phrase": sid, "texte": phrases[sid], **audios[sid]}
            ok += 1
            if k % 20 == 0:
                print(f"    {k}/{len(refs)}")
            time.sleep(0.4)
        cred_path.write_text(json.dumps(credits, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"{ok} fichiers audio prêts dans public/audio/kab/, {ko} en échec. Crédits : {cred_path.relative_to(ROOT)}")
        return

    index: dict[str, int] = {}
    for sid in audios:
        index.setdefault(normaliser(phrases[sid]), sid)

    print("3/4 Rapprochement avec les leçons…")
    fichiers = sorted(CONTENT.glob("*.json"))
    docs = {p: json.loads(p.read_text(encoding="utf-8")) for p in fichiers}

    couvertes, partielles, manquantes, deja = [], [], [], 0
    a_telecharger: dict[int, Path] = {}
    credits: dict[str, dict] = {}
    if (AUDIO_DIR / "CREDITS.json").exists():
        credits = json.loads((AUDIO_DIR / "CREDITS.json").read_text(encoding="utf-8"))
    modifs: list[tuple[dict, str]] = []  # (objet, chemin relatif public/)
    deja_vu: dict[str, str | None] = {}  # cible -> chemin audio retenu (None : pas d'audio)

    def traiter(o: dict, fichier: str) -> None:
        nonlocal deja
        cible = o["cible"]
        if o.get("audio") and not args.force:
            deja += 1
            return
        if cible in deja_vu:
            if deja_vu[cible]:
                modifs.append((o, deja_vu[cible]))
            return
        deja_vu[cible] = None
        phrases_ligne = decouper_phrases(cible)
        ids = [index.get(normaliser(p)) for p in phrases_ligne]
        if ids and all(i is not None for i in ids):
            if len(ids) == 1:
                sid = ids[0]
                rel = f"audio/kab/kab-t{sid}.mp3"
                a_telecharger[sid] = ROOT / "public" / rel
                modifs.append((o, rel))
                deja_vu[cible] = rel
                credits[Path(rel).name] = {"tatoeba_phrase": sid, "texte": phrases[sid], **audios[sid]}
                couvertes.append((fichier, cible, [sid]))
            elif args.concat:
                rel = "audio/kab/kab-l" + "-".join(str(i) for i in ids) + ".mp3"
                for sid in ids:
                    a_telecharger[sid] = ROOT / "public" / f"audio/kab/kab-t{sid}.mp3"
                modifs.append((o, rel))
                deja_vu[cible] = rel
                credits[Path(rel).name] = {
                    "tatoeba_phrases": ids,
                    "auteurs": sorted({audios[i]["auteur"] for i in ids}),
                    "licences": sorted({audios[i]["licence"] for i in ids}),
                }
                couvertes.append((fichier, cible, ids))
            else:
                partielles.append((fichier, cible, ids))
        else:
            manquantes.append((fichier, cible, ids))

    for p, doc in docs.items():
        parcourir(doc, lambda o, n=p.name: traiter(o, n))

    # Phrases Tatoeba proches (rapport uniquement)
    cles = list(index)
    proches: dict[str, list[tuple[float, int]]] = {}
    for _, cible, _ in manquantes + partielles:
        for part in decouper_phrases(cible) or [cible]:
            n = normaliser(part)
            cand = [c for c in cles if abs(len(c) - len(n)) <= max(4, len(n) * 0.3)]
            top = difflib.get_close_matches(n, cand, n=3, cutoff=args.seuil)
            proches[part] = [(difflib.SequenceMatcher(None, n, t).ratio(), index[t]) for t in top]

    total = len(couvertes) + len(partielles) + len(manquantes)
    print(f"    {len(couvertes)}/{total} lignes couvertes par un audio identique "
          f"({deja} avaient déjà un audio, {len(partielles)} partielles)")

    # Rapport
    L = [f"# Audio kabyle — rapport du {time.strftime('%d/%m/%Y %H:%M')}", "",
         f"- Phrases kabyles avec audio sur Tatoeba : {len(audios):,}",
         f"- Lignes de leçons distinctes examinées : {total}",
         f"- Couvertes (phrase identique + audio) : {len(couvertes)}",
         f"- Partielles (réplique multi-phrases, tout n'a pas d'audio ou --concat absent) : {len(partielles)}",
         f"- Sans audio : {len(manquantes)}", ""]
    L += ["## Couvertes", ""] + [f"- `{f}` — {c}  (Tatoeba #{', #'.join(map(str, i))})" for f, c, i in couvertes]
    L += ["", "## Partielles", ""] + [f"- `{f}` — {c}" for f, c, _ in partielles]
    L += ["", "## Sans audio — avec phrases Tatoeba proches à valider", ""]
    for f, c, _ in manquantes:
        L.append(f"- `{f}` — **{c}**")
        for part in decouper_phrases(c) or [c]:
            for ratio, sid in proches.get(part, []):
                L.append(f"    - ~{ratio:.0%} #{sid} : {phrases[sid]}")
    RAPPORT.write_text("\n".join(L) + "\n", encoding="utf-8")
    print(f"    Rapport : {RAPPORT.relative_to(ROOT)}")

    if not args.apply:
        print("4/4 Simulation terminée. Relance avec --apply pour télécharger l'audio.")
        return

    print(f"4/4 Téléchargement de {len(a_telecharger)} enregistrements…")
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    echecs = set()
    for k, (sid, dest) in enumerate(sorted(a_telecharger.items()), 1):
        if dest.exists():
            continue
        try:
            telecharger(URL_AUDIO_FICHIER.format(audio_id=audios[sid]["audio_id"]), dest)
        except SystemExit as e:
            print(f"    ! #{sid} ignoré : {e}")
            echecs.add(sid)
            continue
        if k % 20 == 0:
            print(f"    {k}/{len(a_telecharger)}")
        time.sleep(0.4)  # politesse envers le serveur

    appliquees = 0
    for o, rel in modifs:
        dest = ROOT / "public" / rel
        if dest.name.startswith("kab-l"):  # réplique assemblée
            ids = [int(x) for x in re.findall(r"\d+", dest.stem[5:])]
            if any(i in echecs for i in ids):
                continue
            if not dest.exists():
                concat_mp3([ROOT / "public" / f"audio/kab/kab-t{i}.mp3" for i in ids], dest)
        elif not dest.exists():
            continue
        o["audio"] = rel
        appliquees += 1

    for p, doc in docs.items():
        p.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (AUDIO_DIR / "CREDITS.json").write_text(
        json.dumps(credits, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Terminé : {appliquees} lignes reliées à un audio. Crédits : public/audio/kab/CREDITS.json")
    print("Vérifie avec : npm test && npm run dev")


if __name__ == "__main__":
    sys.exit(main())
