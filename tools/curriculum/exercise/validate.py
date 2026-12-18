#!/usr/bin/env python3
import argparse
import json
import re
import sys
from pathlib import Path

FORMAT = "kanarau.exercise.v1"
TRACKS = {"JA", "EN", "ID", "MY"}
FAMILIES = {"COURSE", "JLPT", "TOEIC_LR", "TOEIC_SW", "IELTS_ACADEMIC", "BIPA", "UKBI", "MLT_MB"}
SKILLS = {"VOCABULARY", "GRAMMAR", "READING", "LISTENING", "WRITING", "SPEAKING"}
KINDS = {"PRACTICE", "SECTION", "FULL_MOCK"}
INTERACTIONS = {"SINGLE_CHOICE", "MULTIPLE_CHOICE", "ORDERING", "MATCHING", "COMPLETION", "SHORT_ANSWER", "WRITING", "SPEAKING"}
OBJECTIVE = INTERACTIONS - {"WRITING", "SPEAKING"}
GENERIC_OPTIONS = {
    "none", "other", "unknown", "not listed", "tidak ada", "lainnya", "belum tahu",
    "tidak tercantum", "အခြား", "မသိ", "ဘာမှမဟုတ်",
}
PLACEHOLDERS = re.compile(r"lorem ipsum|placeholder|\bTODO\b|\bTBD\b|coming soon|segera hadir", re.I)
PROHIBITED = re.compile(r"guaranteed (to )?pass|dijamin lulus|predicted band|prediksi band|official band estimate", re.I)
TOP_KEYS = {"formatVersion", "moduleKey", "trackCode", "examFamily", "levelCode", "skill", "sectionCode", "kind", "content"}
CONTENT_KEYS = {"title", "instructions", "timeLimitSeconds", "origin", "originalityDeclaration", "provenance", "stimuli", "questions", "childRevisionIds"}


def nonblank(value):
    return isinstance(value, str) and bool(value.strip())


def normalized(value):
    return re.sub(r"\s+", " ", value.strip().casefold())


def text_leaves(value):
    if isinstance(value, str):
        return [value]
    if isinstance(value, dict):
        return [text for child in value.values() for text in text_leaves(child)]
    if isinstance(value, list):
        return [text for child in value for text in text_leaves(child)]
    return []


class FixtureValidator:
    def __init__(self, path, data):
        self.path = path
        self.data = data
        self.errors = []

    def error(self, path, message):
        self.errors.append(f"{self.path.name}:{path}: {message}")

    def keys(self, value, required, allowed, path):
        if not isinstance(value, dict):
            self.error(path, "must be an object")
            return False
        for key in required:
            if key not in value:
                self.error(f"{path}.{key}", "is required")
        for key in value:
            if key not in allowed:
                self.error(f"{path}.{key}", "is not part of the canonical format")
        return True

    def localized(self, value, path, required=True):
        if value is None and not required:
            return
        if nonblank(value):
            return
        if not isinstance(value, dict):
            self.error(path, "must contain nonblank localized text")
            return
        direct = any(nonblank(value.get(key)) for key in ("id", "en", "my", "target"))
        items = value.get("items")
        if not direct and not isinstance(items, list):
            self.error(path, "must contain id, en, my, target, or matching items")
        if isinstance(items, list):
            item_keys = set()
            for index, item in enumerate(items):
                item_path = f"{path}.items[{index}]"
                if not isinstance(item, dict) or not nonblank(item.get("key")):
                    self.error(item_path, "requires a stable key and label")
                    continue
                if item["key"] in item_keys:
                    self.error(item_path, "duplicates a matching item key")
                item_keys.add(item["key"])
                self.localized(item.get("label"), f"{item_path}.label")

    def scan_text(self, value, path):
        if isinstance(value, str):
            if PLACEHOLDERS.search(value):
                self.error(path, "contains a placeholder")
            if PROHIBITED.search(value):
                self.error(path, "contains a prohibited score/pass claim")
        elif isinstance(value, list):
            for index, child in enumerate(value):
                self.scan_text(child, f"{path}[{index}]")
        elif isinstance(value, dict):
            for key, child in value.items():
                self.scan_text(child, f"{path}.{key}")

    def validate(self):
        data = self.data
        if not self.keys(data, TOP_KEYS - {"sectionCode"}, TOP_KEYS, "$" ):
            return self.errors
        if data.get("formatVersion") != FORMAT:
            self.error("$.formatVersion", f"must be {FORMAT}")
        module_key = data.get("moduleKey", "")
        if not isinstance(module_key, str) or not re.fullmatch(r"[a-z0-9][a-z0-9-]{2,159}", module_key):
            self.error("$.moduleKey", "must be lowercase kebab-case, 3-160 characters")
        if self.path.name != f"{module_key}.v1.json":
            self.error("$.moduleKey", "must exactly match the versioned filename")
        if data.get("trackCode") not in TRACKS:
            self.error("$.trackCode", "is unsupported")
        if data.get("examFamily") not in FAMILIES:
            self.error("$.examFamily", "is unsupported")
        if not nonblank(data.get("levelCode")):
            self.error("$.levelCode", "must be nonblank")
        if data.get("skill") not in SKILLS:
            self.error("$.skill", "is unsupported")
        if data.get("kind") not in KINDS:
            self.error("$.kind", "is unsupported")
        if data.get("kind") == "SECTION" and not nonblank(data.get("sectionCode")):
            self.error("$.sectionCode", "is required for a section")

        content = data.get("content")
        if not self.keys(content, CONTENT_KEYS - {"timeLimitSeconds"}, CONTENT_KEYS, "$.content"):
            return self.errors
        self.localized(content.get("title"), "$.content.title")
        self.localized(content.get("instructions"), "$.content.instructions")
        origin = content.get("origin")
        if origin not in {"ORIGINAL", "LEGACY"}:
            self.error("$.content.origin", "must be ORIGINAL or LEGACY")
        if origin == "ORIGINAL" and not nonblank(content.get("originalityDeclaration")):
            self.error("$.content.originalityDeclaration", "is required for original material")
        self.validate_provenance(content.get("provenance"), origin)
        stimulus_keys = self.validate_stimuli(content.get("stimuli"), data)
        self.validate_questions(content.get("questions"), stimulus_keys, data)
        children = content.get("childRevisionIds")
        if not isinstance(children, list) or any(not isinstance(item, int) or isinstance(item, bool) or item < 1 for item in children):
            self.error("$.content.childRevisionIds", "must be an array of positive revision IDs")
        elif len(children) != len(set(children)):
            self.error("$.content.childRevisionIds", "contains duplicates")
        if data.get("kind") == "FULL_MOCK":
            if content.get("questions"):
                self.error("$.content.questions", "full mocks reference child revisions instead of direct questions")
            if not children:
                self.error("$.content.childRevisionIds", "full mock fixture cannot be empty")
        elif not content.get("questions"):
            self.error("$.content.questions", "practice and section fixtures cannot be empty")
        self.scan_text(content, "$.content")
        return self.errors

    def validate_provenance(self, provenance, origin):
        path = "$.content.provenance"
        if origin != "ORIGINAL":
            return
        required = {"authorship", "formatReferences", "contentSources", "publicationRights"}
        if not isinstance(provenance, dict):
            self.error(path, "is required for original material")
            return
        for key in required:
            if key not in provenance:
                self.error(f"{path}.{key}", "is required")
        if not nonblank(provenance.get("authorship")):
            self.error(f"{path}.authorship", "must describe actual authorship")
        references = provenance.get("formatReferences")
        if not isinstance(references, list) or not references or any(not nonblank(item) for item in references):
            self.error(f"{path}.formatReferences", "must name at least one format reference")
        sources = provenance.get("contentSources")
        if not isinstance(sources, list) or not sources:
            self.error(f"{path}.contentSources", "must contain at least one source declaration")
        else:
            for index, source in enumerate(sources):
                source_path = f"{path}.contentSources[{index}]"
                if not isinstance(source, dict) or any(not nonblank(source.get(key)) for key in ("name", "type", "license")):
                    self.error(source_path, "requires nonblank name, type, and license")
                elif source["type"] not in {"ORIGINAL", "PUBLIC_DOMAIN", "LICENSED"}:
                    self.error(source_path, "has an unsupported source type")
        if provenance.get("publicationRights") not in {"PENDING", "CONFIRMED"}:
            self.error(f"{path}.publicationRights", "must be PENDING or CONFIRMED")

    def validate_stimuli(self, stimuli, data):
        path = "$.content.stimuli"
        keys = set()
        if not isinstance(stimuli, list):
            self.error(path, "must be an array")
            return keys
        for index, stimulus in enumerate(stimuli):
            item_path = f"{path}[{index}]"
            if not isinstance(stimulus, dict):
                self.error(item_path, "must be an object")
                continue
            key = stimulus.get("clientKey")
            if not nonblank(key):
                self.error(f"{item_path}.clientKey", "is required")
            elif key in keys:
                self.error(f"{item_path}.clientKey", "is duplicated")
                keys.add(key)
            else:
                keys.add(key)
            if stimulus.get("type") not in {"TEXT", "PASSAGE", "DIALOGUE", "IMAGE", "AUDIO"}:
                self.error(f"{item_path}.type", "is unsupported")
            if data.get("skill") == "READING" and not nonblank(stimulus.get("body")):
                self.error(f"{item_path}.body", "reading stimuli require a passage/text body")
            self.localized(stimulus.get("supportingText"), f"{item_path}.supportingText", required=False)
            assets = stimulus.get("assets")
            if not isinstance(assets, list):
                self.error(f"{item_path}.assets", "must be an array")
            else:
                positions = set()
                for asset_index, asset in enumerate(assets):
                    asset_path = f"{item_path}.assets[{asset_index}]"
                    if not isinstance(asset, dict) or not isinstance(asset.get("assetId"), int) or asset.get("assetId", 0) < 1:
                        self.error(asset_path, "requires a positive assetId")
                        continue
                    if not nonblank(asset.get("role")):
                        self.error(f"{asset_path}.role", "is required")
                    position = asset.get("position", asset_index + 1)
                    if not isinstance(position, int) or isinstance(position, bool) or position < 1:
                        self.error(f"{asset_path}.position", "must be a positive integer")
                    elif position in positions:
                        self.error(asset_path, "duplicates an asset position")
                    else:
                        positions.add(position)
        if data.get("skill") == "LISTENING":
            if not any(isinstance(item, dict) and item.get("type") in {"AUDIO", "DIALOGUE"} for item in stimuli):
                self.error(path, "listening requires an AUDIO or DIALOGUE stimulus")
            has_audio = any(
                isinstance(item, dict) and isinstance(item.get("assets"), list)
                and any(isinstance(asset, dict) and asset.get("role") == "AUDIO" for asset in item["assets"])
                for item in stimuli
            )
            provenance = data["content"].get("provenance")
            if not isinstance(provenance, dict):
                provenance = {}
            scripts = provenance.get("draftAudioScripts", [])
            if not isinstance(scripts, list):
                self.error("$.content.provenance.draftAudioScripts", "must be an array")
                scripts = []
            if not has_audio and not scripts:
                self.error("$.content.provenance.draftAudioScripts", "audio-free listening drafts require staff-only recording scripts")
            for script in scripts:
                if not isinstance(script, dict):
                    self.error("$.content.provenance.draftAudioScripts", "contains a non-object recording script")
                elif not nonblank(script.get("stimulusKey")) or script["stimulusKey"] not in keys or not nonblank(script.get("script")):
                    self.error("$.content.provenance.draftAudioScripts", "contains an orphan or empty recording script")
        return keys

    def validate_questions(self, questions, stimulus_keys, data):
        path = "$.content.questions"
        if not isinstance(questions, list):
            self.error(path, "must be an array")
            return
        positions = set()
        for index, question in enumerate(questions):
            item_path = f"{path}[{index}]"
            if not isinstance(question, dict):
                self.error(item_path, "must be an object")
                continue
            position = question.get("position")
            if not isinstance(position, int) or isinstance(position, bool) or position < 1:
                self.error(f"{item_path}.position", "must be a positive integer")
            elif position in positions:
                self.error(f"{item_path}.position", "is duplicated")
            else:
                positions.add(position)
            stimulus_key = question.get("stimulusKey")
            if stimulus_key is not None and stimulus_key not in stimulus_keys:
                self.error(f"{item_path}.stimulusKey", "references an unknown stimulus")
            interaction = question.get("interactionType")
            if interaction not in INTERACTIONS:
                self.error(f"{item_path}.interactionType", "is unsupported")
                continue
            self.localized(question.get("prompt"), f"{item_path}.prompt")
            self.localized(question.get("explanation"), f"{item_path}.explanation", required=interaction in OBJECTIVE)
            points = question.get("points")
            if not isinstance(points, (int, float)) or isinstance(points, bool) or points <= 0:
                self.error(f"{item_path}.points", "must be positive")
            if data["content"].get("origin") == "ORIGINAL" and question.get("sourceCourseItemId") is not None:
                self.error(f"{item_path}.sourceCourseItemId", "cannot attach original questions to legacy course progress")
            options = question.get("options")
            option_keys = set()
            option_positions = set()
            option_texts = []
            if not isinstance(options, list):
                self.error(f"{item_path}.options", "must be an array")
                options = []
            for option_index, option in enumerate(options):
                option_path = f"{item_path}.options[{option_index}]"
                if not isinstance(option, dict):
                    self.error(option_path, "must be an object")
                    continue
                key = option.get("key")
                if not nonblank(key):
                    self.error(f"{option_path}.key", "is required")
                elif key in option_keys:
                    self.error(f"{option_path}.key", "is duplicated")
                    option_keys.add(key)
                else:
                    option_keys.add(key)
                option_position = option.get("position")
                if not isinstance(option_position, int) or isinstance(option_position, bool) or option_position < 1:
                    self.error(f"{option_path}.position", "must be a positive integer")
                elif option_position in option_positions:
                    self.error(f"{option_path}.position", "is duplicated")
                else:
                    option_positions.add(option_position)
                self.localized(option.get("text"), f"{option_path}.text")
                texts = [normalized(text) for text in text_leaves(option.get("text")) if nonblank(text)]
                option_texts.append(tuple(sorted(texts)))
                if any(text in GENERIC_OPTIONS for text in texts):
                    self.error(f"{option_path}.text", "generic distractors are prohibited")
            if len(option_texts) != len(set(option_texts)):
                self.error(f"{item_path}.options", "contains duplicate option text")
            key = question.get("answerKey")
            if interaction in {"SINGLE_CHOICE", "MULTIPLE_CHOICE", "ORDERING"}:
                if len(options) < 2:
                    self.error(f"{item_path}.options", "requires at least two options")
                correct = key.get("correct") if isinstance(key, dict) else None
                if not isinstance(correct, list) or not correct or any(not nonblank(item) for item in correct):
                    self.error(f"{item_path}.answerKey.correct", "must be a nonblank key array")
                    continue
                if len(correct) != len(set(correct)) or not set(correct).issubset(option_keys):
                    self.error(f"{item_path}.answerKey.correct", "contains duplicate or unknown option keys")
                if interaction == "SINGLE_CHOICE" and len(correct) != 1:
                    self.error(f"{item_path}.answerKey.correct", "single choice requires exactly one answer")
                if interaction == "ORDERING" and (len(correct) != len(options) or set(correct) != option_keys):
                    self.error(f"{item_path}.answerKey.correct", "ordering must include every option exactly once")
                if interaction == "ORDERING" and "starPosition" in key:
                    star_position = key.get("starPosition")
                    if type(star_position) is not int or not 0 <= star_position < len(options):
                        self.error(f"{item_path}.answerKey.starPosition", "must be a zero-based option position")
            elif interaction == "MATCHING":
                correct = key.get("correct") if isinstance(key, dict) else None
                prompt_items = question.get("prompt", {}).get("items", []) if isinstance(question.get("prompt"), dict) else []
                left_keys = {item.get("key") for item in prompt_items if isinstance(item, dict) and nonblank(item.get("key"))}
                if not isinstance(correct, dict) or not correct or set(correct) != left_keys:
                    self.error(f"{item_path}.answerKey.correct", "must map every prompt item exactly once")
                elif any(not nonblank(value) or value not in option_keys for value in correct.values()):
                    self.error(f"{item_path}.answerKey.correct", "references an unknown option")
                if not options or not left_keys:
                    self.error(item_path, "matching requires prompt items and options")
            elif interaction in {"COMPLETION", "SHORT_ANSWER"}:
                accepted = key.get("accepted") if isinstance(key, dict) else None
                if not isinstance(accepted, list) or not accepted or any(not nonblank(item) for item in accepted):
                    self.error(f"{item_path}.answerKey.accepted", "requires nonblank accepted answers")
                if options:
                    self.error(f"{item_path}.options", "text-response questions cannot have choice options")
            else:
                rubric = question.get("rubric")
                if not isinstance(rubric, dict) or not isinstance(rubric.get("criteria"), list) or not rubric.get("criteria"):
                    self.error(f"{item_path}.rubric.criteria", "production tasks require assessment criteria")
                if not isinstance(rubric, dict) or rubric.get("feedbackPolicy") != "QUALITATIVE_ONLY_NO_OFFICIAL_SCORE":
                    self.error(f"{item_path}.rubric.feedbackPolicy", "must require qualitative feedback without official scores")
                if key is not None:
                    self.error(f"{item_path}.answerKey", "production tasks cannot have an objective answer key")


def main():
    parser = argparse.ArgumentParser(description="Validate Kanarau canonical exercise fixtures")
    parser.add_argument("--check", action="store_true", help="validate without writing files")
    parser.add_argument("paths", nargs="*", type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    schema_path = root / "schema.v1.json"
    try:
        json.loads(schema_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        print(f"Invalid schema: {error}", file=sys.stderr)
        return 2
    paths = args.paths or sorted((root / "fixtures").glob("*.json"))
    if not paths:
        print("No fixtures found", file=sys.stderr)
        return 1
    all_errors = []
    module_keys = {}
    count = 0
    for path in paths:
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            all_errors.append(f"{path}: {error}")
            continue
        count += 1
        all_errors.extend(FixtureValidator(path, data).validate())
        module_key = data.get("moduleKey") if isinstance(data, dict) else None
        if module_key in module_keys:
            all_errors.append(f"{path}: duplicate moduleKey also used by {module_keys[module_key]}")
        elif module_key:
            module_keys[module_key] = path
    if all_errors:
        print("\n".join(all_errors), file=sys.stderr)
        print(f"FAILED: {len(all_errors)} error(s) in {count} fixture(s)", file=sys.stderr)
        return 1
    print(f"OK: {count} canonical {FORMAT} fixture(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
