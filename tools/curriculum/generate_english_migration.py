#!/usr/bin/env python3
"""
Generate the Flyway migration that seeds the English exam-preparation track
(TOEIC 1-3 and IELTS 1-3) from the plain-text sources in ./data_en.

Usage:
    python3 tools/curriculum/generate_english_migration.py           # writes V27
    python3 tools/curriculum/generate_english_migration.py --check   # validate only

Source format (one file per level, UTF-8):

    @track EN
    @level TOEIC-1
    @deck_base 3100           # deck ids = deck_base + day number

    ## title_target | title_id | title_en | title_my
    type | target | ipa | meaning_id | meaning_en | meaning_my | notes_id | notes_en |
    notes_my | example | example_id | example_my

* meaning_en is a short learner's-dictionary definition in English.
* notes carry the exam tip (which TOEIC part / IELTS criterion the item serves).
* ipa is British-style IPA for single words, "-" for phrases and grammar patterns.
* example_meaning_en is the English example itself.

Word-list sources consulted for frequency (used for selection only; definitions,
notes and examples are original):
  - Browne, C. & Culligan, B. (2016). The TOEIC Service List (TSL) 1.2. CC BY-SA 4.0.
  - Browne, C., Culligan, B. & Phillips, J. (2013). The New Academic Word List (NAWL) 1.2. CC BY-SA 4.0.
  Retrieved from https://www.newgeneralservicelist.com
Exam structure follows the official public descriptions from ETS (TOEIC L&R) and
British Council / IDP / Cambridge (IELTS). No test items are reproduced.
"""
from __future__ import annotations

import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data_en"
MIGRATION = (
    ROOT.parent.parent
    / "api/src/main/resources/db/migration/V27__english_toeic_and_ielts_curriculum.sql"
)

VALID_TYPES = {"VOCABULARY", "EXPRESSION", "GRAMMAR"}
MIN_ITEMS_PER_DECK = 6
BURMESE = re.compile(r"[က-႟]")
# Characters that must never appear (typos from other Indic scripts, stray separators)
FORBIDDEN = re.compile(r"[ऀ-ॿ|]")

LEVELS = [
    ("TOEIC-1", "TOEIC 1 · 450–600",
     "Target skor 450–600: foto Part 1, tanya-jawab Part 2, kantor, jadwal, perjalanan & dasar Part 5",
     "Target 450–600: Part 1 photos, Part 2 responses, office, schedules, travel & Part 5 basics",
     "ရမှတ် ၄၅၀–၆၀၀- Part 1 ဓာတ်ပုံ၊ Part 2 တုံ့ပြန်မှု၊ ရုံး၊ အချိန်ဇယား၊ ခရီးသွားနှင့် Part 5 အခြေခံ", 1),
    ("TOEIC-2", "TOEIC 2 · 600–785",
     "Target skor 600–785: SDM, keuangan, pengiriman, pemasaran, kontrak, pengumuman Part 3–4 & tata bahasa Part 5",
     "Target 600–785: HR, finance, shipping, marketing, contracts, Part 3–4 announcements & Part 5 grammar",
     "ရမှတ် ၆၀၀–၇၈၅- HR၊ ဘဏ္ဍာရေး၊ ကုန်ပို့ဆောင်ရေး၊ စျေးကွက်၊ စာချုပ်၊ Part 3–4 ကြေညာချက်နှင့် Part 5 သဒ္ဒါ", 2),
    ("TOEIC-3", "TOEIC 3 · 785+",
     "Target skor 785+: struktur perusahaan, kolokasi, transisi Part 6, parafrase Part 7, kata mirip & email bisnis",
     "Target 785+: corporate language, collocations, Part 6 transitions, Part 7 paraphrases, confusing words & business email",
     "ရမှတ် ၇၈၅+- ကုမ္ပဏီဘာသာစကား၊ စကားတွဲ၊ Part 6 ဆက်စပ်စကား၊ Part 7 အဓိပ္ပာယ်တူ၊ ရောထွေးတတ်သောစကားနှင့် စီးပွားရေးအီးမေးလ်", 3),
    ("IELTS-1", "IELTS 1 · Band 5–5.5",
     "Speaking Part 1, Listening Part 1 (ejaan & angka), menyampaikan opini, kelancaran & tata bahasa Band 6",
     "Speaking Part 1, Listening Part 1 (spelling & numbers), opinions, fluency & Band 6 grammar",
     "Speaking Part 1၊ Listening Part 1 (စာလုံးပေါင်းနှင့် ဂဏန်း)၊ ထင်မြင်ချက်၊ ချောမွေ့မှုနှင့် Band 6 သဒ္ဒါ", 4),
    ("IELTS-2", "IELTS 2 · Band 6–6.5",
     "Writing Task 1 (tren, perbandingan, proses, peta), frasa esai Task 2, Speaking Part 2 & topik umum",
     "Writing Task 1 (trends, comparisons, processes, maps), Task 2 essay phrases, Speaking Part 2 & common topics",
     "Writing Task 1 (ဦးတည်ချက်၊ နှိုင်းယှဉ်ချက်၊ လုပ်ငန်းစဉ်၊ မြေပုံ)၊ Task 2 စကားစု၊ Speaking Part 2 နှင့် အဖြစ်များသော အကြောင်းအရာ", 5),
    ("IELTS-3", "IELTS 3 · Band 7+",
     "Kosakata akademik, hedging, kolokasi, kohesi, parafrase Reading, Speaking Part 3 & tata bahasa kompleks",
     "Academic vocabulary, hedging, collocations, cohesion, Reading paraphrase, Speaking Part 3 & complex grammar",
     "ပညာရပ်ဝေါဟာရ၊ ချင့်ချိန်ပြောဆိုမှု၊ စကားတွဲ၊ ဆက်စပ်မှု၊ Reading စကားပြန်ပြောခြင်း၊ Speaking Part 3 နှင့် ရှုပ်ထွေးသောသဒ္ဒါ", 6),
]


@dataclass
class Item:
    item_type: str
    target: str
    ipa: str | None
    meaning_id: str
    meaning_en: str
    meaning_my: str
    notes_id: str | None
    notes_en: str | None
    notes_my: str | None
    example: str | None
    example_id: str | None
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
    level: str
    deck_base: int
    decks: list[Deck] = field(default_factory=list)


def none_if_blank(v: str) -> str | None:
    v = v.strip()
    return v if v and v != "-" else None


def parse_file(path: Path) -> LevelFile:
    level = None
    base = None
    decks: list[Deck] = []
    for ln, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        where = f"{path.name}:{ln}"
        if line.startswith("@track"):
            if line.split()[1] != "EN":
                raise SystemExit(f"{where}: only @track EN is supported here")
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
        if len(f) != 12:
            raise SystemExit(f"{where}: EN item needs 12 fields, got {len(f)}: {line[:90]}")
        t, target, ipa, mid, men, mmy, nid, nen, nmy, ex, exid, exmy = f
        decks[-1].items.append(Item(
            t, target, none_if_blank(ipa), mid, men, mmy,
            none_if_blank(nid), none_if_blank(nen), none_if_blank(nmy),
            none_if_blank(ex), none_if_blank(exid), none_if_blank(exmy), where))
    if not (level and base is not None):
        raise SystemExit(f"{path.name}: missing @level/@deck_base")
    return LevelFile(path, level, base, decks)


def validate(files: list[LevelFile]) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    seen_ids: set[int] = set()
    # Targets must be unique within an exam family (TOEIC-*, IELTS-*); the two exams may
    # legitimately share a word with different exam notes.
    seen: dict[str, dict[str, str]] = {}
    known_levels = {code for code, *_ in LEVELS}
    for lf in files:
        if lf.level not in known_levels:
            errors.append(f"{lf.path.name}: level {lf.level} missing from LEVELS")
        family = lf.level.split("-")[0]
        fam_seen = seen.setdefault(family, {})
        for d in lf.decks:
            if d.deck_id in seen_ids:
                errors.append(f"{lf.path.name}: duplicate deck id {d.deck_id}")
            seen_ids.add(d.deck_id)
            if len(d.title_target) > 150 or len(d.title_my) > 150:
                errors.append(f"{lf.path.name}: deck title too long: {d.title_target}")
            if len(d.items) < MIN_ITEMS_PER_DECK:
                errors.append(f"{lf.path.name}: deck '{d.title_en}' has only {len(d.items)} items")
            meanings_id: set[str] = set()
            for it in d.items:
                if it.item_type not in VALID_TYPES:
                    errors.append(f"{it.source}: invalid type {it.item_type}")
                key = it.target.lower()
                if key in fam_seen:
                    errors.append(f"{it.source}: duplicate target '{it.target}' (also {fam_seen[key]})")
                fam_seen[key] = it.source
                if it.meaning_id.lower() in meanings_id:
                    errors.append(f"{it.source}: duplicate meaning_id in deck '{it.meaning_id}'")
                meanings_id.add(it.meaning_id.lower())
                if not BURMESE.search(it.meaning_my):
                    errors.append(f"{it.source}: meaning_my is not Burmese script")
                for label, val in (("notes_my", it.notes_my), ("example_my", it.example_my)):
                    if val and not BURMESE.search(val):
                        errors.append(f"{it.source}: {label} is not Burmese script")
                for val in (it.target, it.meaning_id, it.meaning_en, it.meaning_my, it.notes_id or "",
                            it.notes_en or "", it.notes_my or "", it.example or "", it.example_id or "",
                            it.example_my or ""):
                    if FORBIDDEN.search(val):
                        errors.append(f"{it.source}: forbidden character in '{val[:40]}'")
                if BURMESE.search(it.meaning_id + it.meaning_en + (it.example or "")):
                    errors.append(f"{it.source}: Burmese script in an English/Indonesian field")
                if it.ipa and not (it.ipa.startswith("/") and it.ipa.endswith("/")):
                    errors.append(f"{it.source}: IPA must be wrapped in slashes")
                if not it.example:
                    errors.append(f"{it.source}: missing example")
                elif it.item_type == "VOCABULARY":
                    stem = re.sub(r"[^a-z]", "", it.target.lower().split()[0])[:5]
                    if stem and stem not in it.example.lower().replace("-", ""):
                        warnings.append(f"{it.source}: example may not contain '{it.target}'")
    return errors, warnings


def q(v: str | None) -> str:
    if v is None:
        return "NULL"
    return "'" + v.replace("'", "''") + "'"


def render(files: list[LevelFile]) -> str:
    out: list[str] = []
    w = out.append
    w("-- ====================================================================")
    w("-- V27: English exam preparation - TOEIC 1-3 and IELTS 1-3")
    w("-- GENERATED by tools/curriculum/generate_english_migration.py - edit the")
    w("-- sources in tools/curriculum/data_en and re-run the generator.")
    w("--")
    w("-- Replaces the placeholder CEFR-A2..C1 levels from V22. Word selection was")
    w("-- checked against the TOEIC Service List 1.2 and the New Academic Word List 1.2")
    w("-- (Browne, Culligan & Phillips, CC BY-SA 4.0, newgeneralservicelist.com).")
    w("-- Definitions, exam notes and example sentences are original.")
    w("-- ====================================================================")
    w("")
    w("-- 1. Remove the placeholder CEFR content")
    w("DELETE FROM course_items WHERE track_code = 'EN';")
    w("DELETE FROM course_decks WHERE track_code = 'EN';")
    w("DELETE FROM course_deck_progress WHERE track_code = 'EN';")
    w("DELETE FROM course_levels WHERE track_code = 'EN';")
    w("UPDATE users SET current_track_level = 'TOEIC-1' WHERE current_track_level LIKE 'CEFR-%';")
    w("")
    w("UPDATE course_tracks SET")
    w("  title_id = 'Bahasa Inggris (TOEIC/IELTS)', title_en = 'English (TOEIC/IELTS)',")
    w("  title_my = 'အင်္ဂလိပ်ဘာသာ (TOEIC/IELTS)', is_active = TRUE,")
    w("  description_id = 'Persiapan TOEIC dan IELTS dengan materi terpisah: bisnis & kantor untuk TOEIC, akademik & speaking/writing untuk IELTS.',")
    w("  description_en = 'TOEIC and IELTS preparation with separate material: business English for TOEIC, academic English and speaking/writing for IELTS.',")
    w("  description_my = 'TOEIC နှင့် IELTS အတွက် သီးခြားသင်ခန်းစာ- TOEIC အတွက် စီးပွားရေးအင်္ဂလိပ်၊ IELTS အတွက် ပညာရပ်ဆိုင်ရာနှင့် speaking/writing။'")
    w("WHERE code = 'EN';")
    w("")
    w("-- 2. Level metadata")
    for code, name, did, den, dmy, sort in LEVELS:
        w("INSERT INTO course_levels (track_code, level_code, level_name, description_id, "
          "description_en, description_my, sort_order) VALUES "
          f"('EN', {q(code)}, {q(name)}, {q(did)}, {q(den)}, {q(dmy)}, {sort});")
    w("")
    for lf in files:
        w(f"-- 3. EN {lf.level}: {len(lf.decks)} decks, "
          f"{sum(len(d.items) for d in lf.decks)} items ({lf.path.name})")
        for d in lf.decks:
            w("INSERT INTO course_decks (id, track_code, level_code, day_number, title_target, "
              "title_id, title_en, title_my, item_count) VALUES "
              f"({d.deck_id}, 'EN', {q(lf.level)}, {d.day}, {q(d.title_target)}, "
              f"{q(d.title_id)}, {q(d.title_en)}, {q(d.title_my)}, {len(d.items)});")
        w("INSERT INTO course_items (deck_id, track_code, level_code, target_text, romanization, "
          "item_type, meaning_id, meaning_en, meaning_my, notes_id, notes_en, notes_my, "
          "example_target, example_meaning_id, example_meaning_en, example_meaning_my, sort_order) VALUES")
        rows = []
        for d in lf.decks:
            for i, it in enumerate(d.items, 1):
                rows.append(
                    f"({d.deck_id}, 'EN', {q(lf.level)}, {q(it.target)}, {q(it.ipa)}, "
                    f"{q(it.item_type)}, {q(it.meaning_id)}, {q(it.meaning_en)}, {q(it.meaning_my)}, "
                    f"{q(it.notes_id)}, {q(it.notes_en)}, {q(it.notes_my)}, {q(it.example)}, "
                    f"{q(it.example_id)}, {q(it.example)}, {q(it.example_my)}, {i})")
        w(",\n".join(rows) + ";")
        w("")
    return "\n".join(out)


def main() -> None:
    files = sorted((parse_file(p) for p in DATA_DIR.glob("*.txt")), key=lambda lf: lf.deck_base)
    errors, warnings = validate(files)
    total = 0
    for lf in files:
        n = sum(len(d.items) for d in lf.decks)
        total += n
        print(f"EN {lf.level:<8} {len(lf.decks):>2} decks {n:>4} items  ({lf.path.name})")
    print(f"total {total} items")
    for wmsg in warnings:
        print("warning:", wmsg)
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
