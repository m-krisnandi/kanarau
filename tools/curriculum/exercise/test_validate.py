import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location("kanarau_exercise_validator", ROOT / "validate.py")
validator_module = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(validator_module)
FixtureValidator = validator_module.FixtureValidator


class FixtureValidatorTest(unittest.TestCase):
    def load(self, name):
        path = ROOT / "fixtures" / name
        return path, json.loads(path.read_text(encoding="utf-8"))

    def validate(self, path, data):
        return FixtureValidator(path, data).validate()

    def test_all_shipped_fixtures_are_valid(self):
        for path in sorted((ROOT / "fixtures").glob("*.json")):
            with self.subTest(fixture=path.name):
                data = json.loads(path.read_text(encoding="utf-8"))
                self.assertEqual([], self.validate(path, data))

    def test_all_generated_legacy_fixtures_are_valid(self):
        for path in sorted((ROOT / "legacy-fixtures").glob("*.v1.json")):
            with self.subTest(fixture=path.name):
                data = json.loads(path.read_text(encoding="utf-8"))
                self.assertEqual([], self.validate(path, data))

    def test_star_position_must_be_a_valid_zero_based_integer(self):
        path = ROOT / "legacy-fixtures" / "legacy-ja-jlpt-n2-bunpo-unit-star-n2.v1.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        question = next(item for item in data["content"]["questions"] if item["interactionType"] == "ORDERING")
        for invalid in (-1, 4, 1.5, True, "2"):
            with self.subTest(starPosition=invalid):
                question["answerKey"]["starPosition"] = invalid
                errors = self.validate(path, data)
                self.assertTrue(any("answerKey.starPosition" in error for error in errors))

    def test_null_listening_provenance_reports_errors_without_crashing(self):
        path, data = self.load("en-toeic-listening-response-foundation.v1.json")
        data["content"]["provenance"] = None
        for stimulus in data["content"]["stimuli"]:
            stimulus["assets"] = None
        errors = self.validate(path, data)
        self.assertTrue(any("provenance" in error for error in errors))
        self.assertTrue(any("draftAudioScripts" in error for error in errors))

    def test_localized_generic_distractor_is_rejected(self):
        path, data = self.load("ja-jlpt-n5-particle-context.v1.json")
        data["content"]["questions"][0]["options"][0]["text"] = {"id": "None", "en": "None"}
        errors = self.validate(path, data)
        self.assertTrue(any("generic distractors are prohibited" in error for error in errors))

    def test_duplicate_localized_options_ignore_object_key_order(self):
        path, data = self.load("ja-jlpt-n5-particle-context.v1.json")
        options = data["content"]["questions"][0]["options"]
        options[0]["text"] = {"id": " sama ", "en": "Same"}
        options[1]["text"] = {"en": "same", "id": "sama"}
        errors = self.validate(path, data)
        self.assertTrue(any("duplicate option text" in error for error in errors))

    def test_malformed_positions_and_keys_report_errors_without_crashing(self):
        path, data = self.load("ja-jlpt-n5-particle-context.v1.json")
        question = data["content"]["questions"][0]
        question["position"] = []
        question["options"][0]["position"] = {}
        question["options"][0]["key"] = []
        errors = self.validate(path, data)
        self.assertTrue(any("position" in error and "positive integer" in error for error in errors))
        self.assertTrue(any("options[0].key" in error for error in errors))

    def test_non_array_audio_scripts_are_rejected(self):
        path, data = self.load("en-toeic-listening-response-foundation.v1.json")
        data["content"]["provenance"]["draftAudioScripts"] = {"script": "not an array"}
        errors = self.validate(path, data)
        self.assertTrue(any("draftAudioScripts" in error and "must be an array" in error for error in errors))

    def test_malformed_matching_keys_do_not_crash(self):
        path, data = self.load("en-ielts-academic-reading-seed-library.v1.json")
        question = data["content"]["questions"][0]
        question["prompt"]["items"][0]["key"] = []
        question["answerKey"]["correct"] = {"paragraph": []}
        errors = self.validate(path, data)
        self.assertTrue(errors)


if __name__ == "__main__":
    unittest.main()
