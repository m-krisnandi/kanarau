#!/usr/bin/env python3
"""
Generate the Flyway migration that seeds the Indonesian (BIPA 2-7) and
Burmese (Myanmar 1-4) course curriculum from the plain-text sources in ./data.

Usage:
    python3 tools/curriculum/generate_migration.py            # writes the migration
    python3 tools/curriculum/generate_migration.py --check    # validate only

Source format (one file per level, UTF-8):

    @track ID                 # ID = learner studies Indonesian (explanations in my/en)
    @level BIPA-2             # MY = learner studies Burmese (explanations in id/en)
    @deck_base 1100           # deck ids = deck_base + day number

    ## title_target | title_id | title_en | title_my
    <item line>
    <item line>

Item line fields are separated by " | ".

    Track ID (11 fields):
      type | target | meaning_id | meaning_en | meaning_my | notes_id | notes_en |
      notes_my | example | example_en | example_my
      (example_meaning_id is the example itself; romanization is derived by
       syllabifying short Indonesian items.)

    Track MY (10 fields):
      type | target | romanization | meaning_id | meaning_en | notes_id | notes_en |
      example | example_id | example_en
      (meaning_my mirrors the Burmese target; Burmese notes/examples are not needed
       because Burmese natives cannot pick the Burmese track.)

Lines starting with "#" (single) and blank lines are ignored.
"""
from __future__ import annotations

import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
MIGRATION = (
    ROOT.parent.parent
    / "api/src/main/resources/db/migration/V26__complete_bipa_and_myanmar_curriculum.sql"
)

VALID_TYPES = {"VOCABULARY", "EXPRESSION", "GRAMMAR", "ALPHABET"}
MIN_ITEMS_PER_DECK = 6

# Level metadata: (track, code, name, desc_id, desc_en, desc_my, sort_order)
LEVELS = [
    ("ID", "BIPA-1", "BIPA 1",
     "Pemula: salam, perkenalan diri, angka & kebutuhan sehari-hari yang konkret",
     "Beginner: greetings, self-introduction, numbers & concrete daily needs",
     "အခြေခံ- နှုတ်ဆက်ခြင်း၊ မိမိကိုယ်ကို မိတ်ဆက်ခြင်း၊ ဂဏန်းများနှင့် နေ့စဉ်လိုအပ်ချက်များ", 1),
    ("ID", "BIPA-2", "BIPA 2",
     "Dasar: rutinitas, belanja, arah, kesehatan & aspek waktu (sudah, sedang, akan)",
     "Elementary: routines, shopping, directions, health & time markers (sudah, sedang, akan)",
     "အခြေခံအဆင့်- နေ့စဉ်လုပ်ရိုးလုပ်စဉ်၊ ဈေးဝယ်ခြင်း၊ လမ်းညွှန်၊ ကျန်းမာရေးနှင့် အချိန်ပြစကားလုံးများ", 2),
    ("ID", "BIPA-3", "BIPA 3",
     "Madya awal: pengalaman, rencana, pendapat sederhana & imbuhan ber-, me-, di-",
     "Lower-intermediate: experiences, plans, simple opinions & the affixes ber-, me-, di-",
     "အလယ်အလတ်အစ- အတွေ့အကြုံ၊ အစီအစဉ်၊ ရိုးရှင်းသောထင်မြင်ချက်နှင့် ber-, me-, di- ရှေ့ဆက်များ", 3),
    ("ID", "BIPA-4", "BIPA 4",
     "Madya: dunia kerja, layanan publik, berita & imbuhan -kan, -i, ke-an, pe-an",
     "Intermediate: work life, public services, news & the affixes -kan, -i, ke-an, pe-an",
     "အလယ်အလတ်- အလုပ်ခွင်၊ အများပြည်သူဝန်ဆောင်မှု၊ သတင်းနှင့် -kan, -i, ke-an, pe-an နောက်ဆက်များ", 4),
    ("ID", "BIPA-5", "BIPA 5",
     "Madya atas: diskusi isu sosial, argumentasi, surat resmi & konjungsi antarkalimat",
     "Upper-intermediate: social issues, argumentation, formal letters & discourse connectors",
     "အလယ်အလတ်အထက်- လူမှုရေးပြဿနာ ဆွေးနွေးခြင်း၊ ဆင်ခြေပေးခြင်း၊ တရားဝင်စာနှင့် ဝါကျဆက်စကားများ", 5),
    ("ID", "BIPA-6", "BIPA 6",
     "Lanjut: bahasa akademik, presentasi profesional, laporan & ejaan baku (EYD)",
     "Advanced: academic language, professional presentations, reports & standard spelling (EYD)",
     "အဆင့်မြင့်- ပညာရပ်ဆိုင်ရာဘာသာစကား၊ ပရော်ဖက်ရှင်နယ်တင်ပြချက်၊ အစီရင်ခံစာနှင့် စံစာလုံးပေါင်း (EYD)", 6),
    ("ID", "BIPA-7", "BIPA 7",
     "Mahir: peribahasa, sastra, retorika, bahasa hukum & kebijakan setara UKBI tertinggi",
     "Mastery: proverbs, literature, rhetoric, legal & policy language at top UKBI standard",
     "ကျွမ်းကျင်- စကားပုံ၊ စာပေ၊ ဟောပြောနည်း၊ ဥပဒေနှင့် မူဝါဒဘာသာစကား (UKBI အမြင့်ဆုံးအဆင့်)", 7),
    ("MY", "FOUNDATION", "Fondasi Aksara",
     "33 konsonan, vokal, medial & ungkapan pertama",
     "33 consonants, vowels, medials & first phrases",
     "ဗျည်း ၃၃ လုံး၊ သရ၊ ဗျည်းတွဲနှင့် အခြေခံစကား", 1),
    ("MY", "MLT-1", "Myanmar 1 (Dasar)",
     "Vokal & nada, partikel kalimat, kata kerja inti & kebutuhan harian",
     "Vowels & tones, sentence particles, core verbs & daily needs",
     "သရနှင့် အသံ၊ ဝါကျအဆုံးသတ်ပစ္စည်း၊ အခြေခံကြိယာနှင့် နေ့စဉ်လိုအပ်ချက်", 2),
    ("MY", "MLT-2", "Myanmar 2 (Pra-Menengah)",
     "Pola SOV, kala lampau & akan datang, penghubung kalimat & dialog nyata",
     "SOV patterns, past & future, connectors & real-life dialogues",
     "ကတ္တား-ကံ-ကြိယာ ဝါကျ၊ အတိတ်နှင့် အနာဂတ်၊ ဆက်စပ်စကားနှင့် လက်တွေ့စကားပြော", 3),
    ("MY", "MLT-3", "Myanmar 3 (Menengah)",
     "Kerja, kesehatan, budaya, berita & ragam sopan",
     "Work, health, culture, news & polite register",
     "အလုပ်၊ ကျန်းမာရေး၊ ယဉ်ကျေးမှု၊ သတင်းနှင့် ယဉ်ကျေးသောစကား", 4),
    ("MY", "MLT-4", "Myanmar 4 (Mahir)",
     "Ragam tulis (စာစကား), bahasa resmi, peribahasa & sastra",
     "Literary register, formal language, proverbs & literature",
     "စာစကား၊ တရားဝင်ဘာသာစကား၊ စကားပုံနှင့် စာပေ", 5),
]

# Corrections for BIPA-1 examples that did not contain the word being taught.
BIPA1_EXAMPLE_FIXES = [
    ("Sepuluh", "Ada sepuluh orang di dalam kelas.", "There are ten people in the classroom.",
     "စာသင်ခန်းထဲမှာ လူဆယ်ယောက် ရှိပါတယ်။"),
    ("Seribu", "Harga permen ini seribu rupiah.", "This candy costs one thousand rupiah.",
     "ဒီသကြားလုံးက ရူပီးယား တစ်ထောင် ကျပါတယ်။"),
    ("Pesan", "Saya mau pesan nasi goreng satu.", "I would like to order one fried rice.",
     "ကျွန်တော် ထမင်းကြော် တစ်ပွဲ မှာချင်ပါတယ်။"),
    ("Kantong plastik", "Maaf, saya tidak perlu kantong plastik.", "Sorry, I don't need a plastic bag.",
     "တောင်းပန်ပါတယ်၊ ကျွန်တော် ပလတ်စတစ်အိတ် မလိုပါဘူး။"),
    ("Seratus", "Harga buku ini seratus ribu rupiah.", "This book costs one hundred thousand rupiah.",
     "ဒီစာအုပ်က ရူပီးယား တစ်သိန်း ကျပါတယ်။"),
]


@dataclass
class Item:
    item_type: str
    target: str
    romanization: str | None
    meaning_id: str
    meaning_en: str
    meaning_my: str
    notes_id: str | None
    notes_en: str | None
    notes_my: str | None
    example: str | None
    example_id: str | None
    example_en: str | None
    example_my: str | None
    source: str


@dataclass
class Deck:
    deck_id: int
    day: int
    title_target: str
    title_id: str
    title_en: str
    title_my: str
    items: list[Item] = field(default_factory=list)


@dataclass
class LevelFile:
    path: Path
    track: str
    level: str
    deck_base: int
    decks: list[Deck] = field(default_factory=list)


# ---------------------------------------------------------------- syllabifier
VOWELS = set("aeiouéè")
DIGRAPHS = ("ng", "ny", "sy", "kh")
DIPHTHONGS_FINAL = ("ai", "au", "oi", "ei")


def _tokens(word: str) -> list[str]:
    out, i = [], 0
    w = word.lower()
    while i < len(w):
        if w[i:i + 2] in DIGRAPHS:
            out.append(w[i:i + 2])
            i += 2
        else:
            out.append(w[i])
            i += 1
    return out


def syllabify_word(word: str) -> str:
    if not word.isalpha():
        return word
    toks = _tokens(word)
    is_v = [t[0] in VOWELS and len(t) == 1 for t in toks]
    sylls: list[list[str]] = [[]]
    i = 0
    n = len(toks)
    while i < n:
        sylls[-1].append(toks[i])
        if is_v[i]:
            # diphthong at word end (pan-tai, pu-lau) or before CV (sam-pai-kan, sau-da-ra)
            if i + 1 < n and (toks[i] + toks[i + 1]) in DIPHTHONGS_FINAL:
                if i + 2 == n:
                    sylls[-1].append(toks[i + 1])
                    break
                if i + 3 < n and not is_v[i + 2] and is_v[i + 3]:
                    sylls[-1].append(toks[i + 1])
                    sylls.append([])
                    i += 2
                    continue
            # count consonants until the next vowel
            j = i + 1
            while j < n and not is_v[j]:
                j += 1
            cons = j - i - 1
            if j >= n:  # trailing consonants close this syllable
                sylls[-1].extend(toks[i + 1:])
                break
            if cons == 0:
                sylls.append([])
            elif cons == 1:
                sylls.append([])
            else:
                # VC-CV / VC-CCV: one consonant closes this syllable (in-struk-si)
                sylls[-1].append(toks[i + 1])
                sylls.append([])
                i += 1
            i += 1
            continue
        i += 1
    return "-".join("".join(s) for s in sylls if s)


def syllabify(text: str) -> str | None:
    words = re.findall(r"[A-Za-zÀ-ÿ]+", text)
    if not words or len(words) > 4 or "..." in text or "…" in text:
        return None
    return " ".join(syllabify_word(w) for w in words)


# ---------------------------------------------------------------- parsing
def none_if_blank(v: str) -> str | None:
    v = v.strip()
    return v if v and v != "-" else None


def parse_file(path: Path) -> LevelFile:
    track = level = None
    base = None
    decks: list[Deck] = []
    for ln, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        where = f"{path.name}:{ln}"
        if line.startswith("@track"):
            track = line.split()[1]
            continue
        if line.startswith("@level"):
            level = line.split()[1]
            continue
        if line.startswith("@deck_base"):
            base = int(line.split()[1])
            continue
        if line.startswith("##"):
            parts = [p.strip() for p in line[2:].split(" | ")]
            if len(parts) != 4:
                raise SystemExit(f"{where}: deck header needs 4 fields, got {len(parts)}")
            day = len(decks) + 1
            decks.append(Deck(base + day, day, *parts))
            continue
        if line.startswith("#"):
            continue
        if not decks:
            raise SystemExit(f"{where}: item before first deck header")
        f = [p.strip() for p in line.split(" | ")]
        if track == "ID":
            if len(f) != 11:
                raise SystemExit(f"{where}: ID item needs 11 fields, got {len(f)}: {line[:80]}")
            t, target, mid, men, mmy, nid, nen, nmy, ex, exen, exmy = f
            item = Item(t, target, syllabify(target), mid, men, mmy,
                        none_if_blank(nid), none_if_blank(nen), none_if_blank(nmy),
                        none_if_blank(ex), none_if_blank(ex), none_if_blank(exen), none_if_blank(exmy),
                        where)
        elif track == "MY":
            if len(f) != 10:
                raise SystemExit(f"{where}: MY item needs 10 fields, got {len(f)}: {line[:80]}")
            t, target, roman, mid, men, nid, nen, ex, exid, exen = f
            item = Item(t, target, none_if_blank(roman), mid, men, target,
                        none_if_blank(nid), none_if_blank(nen), None,
                        none_if_blank(ex), none_if_blank(exid), none_if_blank(exen), None,
                        where)
        else:
            raise SystemExit(f"{where}: unknown track {track!r}")
        decks[-1].items.append(item)
    if not (track and level and base is not None):
        raise SystemExit(f"{path.name}: missing @track/@level/@deck_base")
    return LevelFile(path, track, level, base, decks)


# ---------------------------------------------------------------- validation
def existing_targets() -> dict[str, dict[str, str]]:
    """Targets already seeded by V22/V24 (BIPA-1 and Myanmar FOUNDATION)."""
    mig_dir = MIGRATION.parent
    found: dict[str, dict[str, str]] = {"ID": {}, "MY": {}}
    for name in ("V22__add_multi_language_learning_tracks.sql",
                 "V24__expand_bipa_and_myanmar_curriculum.sql"):
        path = mig_dir / name
        if not path.exists():
            continue
        sql = path.read_text(encoding="utf-8")
        for track, target in re.findall(
                r"\(\d{4},\s*'(ID|MY)',\s*'(?:BIPA-1|FOUNDATION)',\s*'((?:[^']|'')*)'", sql):
            found[track][target.replace("''", "'").lower()] = name
    return found


def validate(files: list[LevelFile]) -> list[str]:
    errors: list[str] = []
    seen_deck_ids: set[int] = set()
    seen_by_track = existing_targets()
    for lf in files:
        seen_targets = seen_by_track.setdefault(lf.track, {})
        for d in lf.decks:
            if d.deck_id in seen_deck_ids:
                errors.append(f"{lf.path.name}: duplicate deck id {d.deck_id}")
            seen_deck_ids.add(d.deck_id)
            if len(d.items) < MIN_ITEMS_PER_DECK:
                errors.append(f"{lf.path.name}: deck '{d.title_id}' has only {len(d.items)} items")
            for it in d.items:
                if it.item_type not in VALID_TYPES:
                    errors.append(f"{it.source}: invalid type {it.item_type}")
                key = it.target.lower()
                if key in seen_targets:
                    errors.append(f"{it.source}: duplicate target '{it.target}' (also {seen_targets[key]})")
                seen_targets[key] = it.source
                # The learner's explanation language must never equal the prompt.
                if lf.track == "ID":
                    for lang, val in (("en", it.meaning_en), ("my", it.meaning_my)):
                        if val.strip().lower() == it.target.strip().lower():
                            errors.append(f"{it.source}: meaning_{lang} equals target")
                    if it.meaning_id.strip().lower() == it.target.strip().lower():
                        errors.append(f"{it.source}: meaning_id should be a definition, not the target")
                    if not re.search(r"[က-႟]", it.meaning_my):
                        errors.append(f"{it.source}: meaning_my is not Burmese script")
                    if it.example_my and not re.search(r"[က-႟]", it.example_my):
                        errors.append(f"{it.source}: example_my is not Burmese script")
                else:
                    if not re.search(r"[က-႟]", it.target):
                        errors.append(f"{it.source}: MY target is not Burmese script")
                    if re.search(r"[က-႟]", it.meaning_id + it.meaning_en):
                        errors.append(f"{it.source}: MY meaning contains Burmese script")
                    if it.example and not re.search(r"[က-႟]", it.example):
                        errors.append(f"{it.source}: MY example is not Burmese script")
    return errors


# ---------------------------------------------------------------- SQL
def q(v: str | None) -> str:
    if v is None:
        return "NULL"
    return "'" + v.replace("'", "''") + "'"


def render(files: list[LevelFile]) -> str:
    out: list[str] = []
    w = out.append
    w("-- ====================================================================")
    w("-- V26: Complete Indonesian (BIPA 1-7) and Burmese (Myanmar 1-4) curriculum")
    w("-- GENERATED by tools/curriculum/generate_migration.py - edit the sources in")
    w("-- tools/curriculum/data and re-run the generator instead of editing this file.")
    w("--")
    w("-- * BIPA levels follow Permendikbud No. 27/2017 (SKL BIPA, 7 levels).")
    w("-- * Plain INSERT/UPDATE only so the script runs on PostgreSQL and H2 (dev).")
    w("-- ====================================================================")
    w("")
    w("-- 1. Level metadata")
    for track, code, name, did, den, dmy, sort in LEVELS:
        w(f"DELETE FROM course_levels WHERE track_code = {q(track)} AND level_code = {q(code)};")
        w("INSERT INTO course_levels (track_code, level_code, level_name, description_id, "
          "description_en, description_my, sort_order) VALUES "
          f"({q(track)}, {q(code)}, {q(name)}, {q(did)}, {q(den)}, {q(dmy)}, {sort});")
    w("")
    w("UPDATE course_tracks SET")
    w("  description_id = 'Pelajari Bahasa Indonesia dari salam sehari-hari hingga tingkat mahir BIPA 7 (setara UKBI tertinggi).',")
    w("  description_en = 'Learn Indonesian from everyday greetings up to mastery at BIPA 7 (top UKBI standard).',")
    w("  description_my = 'နေ့စဉ်နှုတ်ဆက်စကားမှ BIPA 7 ကျွမ်းကျင်အဆင့် (UKBI အမြင့်ဆုံး) အထိ အင်ဒိုနီးရှားဘာသာကို လေ့လာပါ။'")
    w("WHERE code = 'ID';")
    w("UPDATE course_tracks SET")
    w("  description_id = 'Kuasai aksara Myanmar, nada, percakapan harian, ragam sopan hingga bahasa tulis dan sastra.',")
    w("  description_en = 'Master the Burmese script, tones, daily conversation, polite speech, up to literary and formal Burmese.',")
    w("  description_my = 'မြန်မာအက္ခရာ၊ အသံ၊ နေ့စဉ်စကားပြော၊ ယဉ်ကျေးသောစကားမှ စာစကားနှင့် စာပေအထိ လေ့လာပါ။'")
    w("WHERE code = 'MY';")
    w("")
    w("-- 2. Fix BIPA-1 examples that did not contain the taught word")
    for target, ex, en, my in BIPA1_EXAMPLE_FIXES:
        w(f"UPDATE course_items SET example_target = {q(ex)}, example_meaning_id = {q(ex)}, "
          f"example_meaning_en = {q(en)}, example_meaning_my = {q(my)} "
          f"WHERE track_code = 'ID' AND level_code = 'BIPA-1' AND target_text = {q(target)};")
    w("")
    for lf in files:
        w(f"-- 3. {lf.track} {lf.level}: {len(lf.decks)} decks, "
          f"{sum(len(d.items) for d in lf.decks)} items ({lf.path.name})")
        w(f"DELETE FROM course_items WHERE track_code = {q(lf.track)} AND level_code = {q(lf.level)};")
        w(f"DELETE FROM course_decks WHERE track_code = {q(lf.track)} AND level_code = {q(lf.level)};")
        for d in lf.decks:
            w("INSERT INTO course_decks (id, track_code, level_code, day_number, title_target, "
              "title_id, title_en, title_my, item_count) VALUES "
              f"({d.deck_id}, {q(lf.track)}, {q(lf.level)}, {d.day}, {q(d.title_target)}, "
              f"{q(d.title_id)}, {q(d.title_en)}, {q(d.title_my)}, {len(d.items)});")
        w("INSERT INTO course_items (deck_id, track_code, level_code, target_text, romanization, "
          "item_type, meaning_id, meaning_en, meaning_my, notes_id, notes_en, notes_my, "
          "example_target, example_meaning_id, example_meaning_en, example_meaning_my, sort_order) VALUES")
        rows = []
        for d in lf.decks:
            for i, it in enumerate(d.items, 1):
                rows.append(
                    f"({d.deck_id}, {q(lf.track)}, {q(lf.level)}, {q(it.target)}, {q(it.romanization)}, "
                    f"{q(it.item_type)}, {q(it.meaning_id)}, {q(it.meaning_en)}, {q(it.meaning_my)}, "
                    f"{q(it.notes_id)}, {q(it.notes_en)}, {q(it.notes_my)}, {q(it.example)}, "
                    f"{q(it.example_id)}, {q(it.example_en)}, {q(it.example_my)}, {i})")
        w(",\n".join(rows) + ";")
        w("")
    w("-- 4. Recount item_count for every ID/MY deck (V24 left most of them at 0)")
    w("UPDATE course_decks SET item_count = (SELECT COUNT(*) FROM course_items ci "
      "WHERE ci.deck_id = course_decks.id) WHERE track_code IN ('ID', 'MY');")
    w("")
    return "\n".join(out)


def main() -> None:
    files = sorted((parse_file(p) for p in DATA_DIR.glob("*.txt")),
                   key=lambda lf: (lf.track, lf.deck_base))
    errors = validate(files)
    for lf in files:
        n = sum(len(d.items) for d in lf.decks)
        print(f"{lf.track} {lf.level:<7} {len(lf.decks):>2} decks {n:>4} items  ({lf.path.name})")
    if errors:
        print("\n".join(errors), file=sys.stderr)
        raise SystemExit(f"{len(errors)} validation error(s)")
    if "--check" in sys.argv:
        print("OK")
        return
    MIGRATION.write_text(render(files), encoding="utf-8")
    print(f"wrote {MIGRATION}")


if __name__ == "__main__":
    main()
