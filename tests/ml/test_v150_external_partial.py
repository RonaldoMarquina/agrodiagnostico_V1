import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))

from evaluate_v150_cajamarca import EARLY, HEALTHY, LATE, OTHER, metrics
from run_v150_field_development import visual_collision


class PartialFieldEvaluationTest(unittest.TestCase):
    def test_absent_class_and_abstentions_have_distinct_denominators(self):
        truth = [LATE, LATE, HEALTHY, OTHER]
        rows = [{"source": "fixture", "stratum_code": label} for label in truth]
        decisions = [LATE, "NO_CONCLUYENTE", EARLY, "NO_CONCLUYENTE"]
        report = metrics(rows, [{"visible": choice} for choice in decisions])
        self.assertIsNone(report["macro_f1"])
        self.assertIsNone(report["per_class"][EARLY]["recall"]["rate"])
        self.assertEqual(report["per_class"][EARLY]["fp"], 1)
        self.assertEqual(report["per_class"][LATE]["fn"], 1)
        self.assertEqual(report["coverage_supported"]["rate"], 0.5)
        self.assertEqual(report["selective_error_supported"]["rate"], 0)
        self.assertEqual(report["error_all_publications"]["rate"], 0.5)
        self.assertEqual(report["abstention"]["denominator"], 4)

    def test_overlap_is_detected_even_with_different_file_bytes(self):
        control = {"sha256": "a" * 64, "dhash": "0000000000000000"}
        disguised = {"sha256": "b" * 64, "dhash": "000000000000001f"}
        self.assertEqual(visual_collision(disguised, [control]),
                         ("POTENTIAL_DUPLICATE_DHASH", control["sha256"]))
        self.assertIsNone(visual_collision(disguised | {"dhash": "ffffffffffffffff"}, [control]))


if __name__ == "__main__":
    unittest.main()
