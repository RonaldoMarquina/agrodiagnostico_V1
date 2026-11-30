import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ml/src"))

from compare_v150_run07 import (
    INAT_EARLY_ADMIT_IDS,
    INAT_HEALTHY_ADMIT_IDS,
    TZ_VISUAL_DUP_INDICES,
    VOLOS_PURE_HEALTHY_STEMS,
    near,
)
from report_v150_rejection import CLASSES, EARLY, HEALTHY, LATE, OTHER, choose, matrix, metrics


class Run07CurationAndComparisonTests(unittest.TestCase):
    def test_volos_selection_excludes_mixed_stress_and_oversize_unknown(self):
        self.assertEqual(len(VOLOS_PURE_HEALTHY_STEMS), 17)
        for excluded in ("IMG_003", "IMG_004", "IMG_013", "IMG_014", "IMG_015", "IMG_023", "IMG_149"):
            self.assertNotIn(excluded, VOLOS_PURE_HEALTHY_STEMS)

    def test_curated_field_selections_match_visual_audit_counts(self):
        self.assertEqual(len(INAT_EARLY_ADMIT_IDS), 6)
        self.assertEqual(len(INAT_HEALTHY_ADMIT_IDS), 22)
        self.assertEqual(len(TZ_VISUAL_DUP_INDICES), 10)

    def test_gps_proximity_guard_detects_within_1km_and_ignores_missing(self):
        self.assertFalse(near(None, [-8.9, 33.4]))
        self.assertFalse(near([-8.9, 33.4], [float("nan"), 33.4]))
        self.assertTrue(near([-8.9000, 33.4000], [-8.9050, 33.4000]))
        self.assertFalse(near([-8.9000, 33.4000], [-8.9500, 33.4000]))

    def test_constrained_threshold_respects_5pp_recall_guard_against_run05_ref_045(self):
        ref = [54 / 80, 56 / 76]
        # Candidate with slight early recall drop within 5pp and lower false acceptance is eligible
        eligible_m = dict(recall=[50 / 80, 54 / 76], balanced_false=0.10, coverage=[120, 156])
        # Candidate dropping >5pp on late blight is ineligible even with zero false diagnoses
        ineligible_m = dict(recall=[54 / 80, 50 / 76], balanced_false=0.0, coverage=[110, 156])
        self.assertEqual(choose([(0.50, eligible_m), (0.80, ineligible_m)], ref), 0.50)

    def test_metrics_count_abstentions_and_all_false_publications_strictly(self):
        preds = [
            dict(truth=EARLY, argmax=EARLY, confidence=0.60),
            dict(truth=EARLY, argmax=HEALTHY, confidence=0.90),
            dict(truth=LATE, argmax=LATE, confidence=0.40),
            dict(truth=HEALTHY, argmax=LATE, confidence=0.70),
            dict(truth=OTHER, argmax=OTHER, confidence=0.80),
        ]
        m = metrics(matrix(preds, 0.45))
        self.assertEqual(m["recall"], [0.5, 0.0])
        self.assertEqual(m["coverage"], [1, 3])
        self.assertEqual(m["false_healthy"], 1)
        self.assertEqual(m["false_other"], 0)
        self.assertEqual(m["all_errors"], [1, 2])
        self.assertEqual(m["abstentions"], 3)


if __name__ == "__main__":
    unittest.main()
