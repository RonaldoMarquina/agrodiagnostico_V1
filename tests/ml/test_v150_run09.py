from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ml/src"))

from train_v150_run09 import (
    ARCHITECTURES,
    CLASS_WEIGHTS,
    LATE_R09_ADMIT_INDICES,
    OTHER_R09_ADMIT_INDICES,
)


class Run09TargetedImprovementTests(unittest.TestCase):
    def test_curated_run09_selections_exclude_microscopy_drawings_and_tomato_late(self):
        self.assertEqual(len(LATE_R09_ADMIT_INDICES), 8)
        for bad_late in (0, 2, 12, 13, 15, 16, 17, 36, 37):
            self.assertNotIn(bad_late, LATE_R09_ADMIT_INDICES)
        self.assertEqual(len(OTHER_R09_ADMIT_INDICES), 102)
        for bad_other in (44, 63, 64, 69, 77, 108, 109, 116, 122):
            self.assertNotIn(bad_other, OTHER_R09_ADMIT_INDICES)

    def test_late_blight_class_weight_boost_and_architectures(self):
        self.assertGreater(CLASS_WEIGHTS[1], CLASS_WEIGHTS[2])
        self.assertEqual([a for a, _, _ in ARCHITECTURES], ["efficientnet_b0", "efficientnet_b2"])


if __name__ == "__main__":
    unittest.main()
