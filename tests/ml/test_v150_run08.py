from collections import Counter
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ml/src"))

from train_v150_run08 import (
    ARCHITECTURES,
    HEALTHY_V2_ADMIT_INDICES,
    LATE_V2_ADMIT_INDICES,
    OTHER_V2_ADMIT_INDICES,
    TECHNICAL_CLASSES,
    sqrt_source_balanced_indices,
)


class Run08TrainingPipelineTests(unittest.TestCase):
    def test_sqrt_sampler_caps_tiny_sources_and_balances_classes(self):
        rows = []
        # For each class: one large source (100 rows, 10 blocks) and one tiny source (4 rows, 2 blocks)
        for cls in TECHNICAL_CLASSES:
            for i in range(100):
                rows.append({"stratum_code": cls, "source": "large", "split_group": f"{cls}-L-{i % 10}"})
            for i in range(4):
                rows.append({"stratum_code": cls, "source": "tiny", "split_group": f"{cls}-T-{i % 2}"})

        idx = sqrt_source_balanced_indices(rows, seed=42, per_class=120)
        self.assertEqual(idx, sqrt_source_balanced_indices(rows, seed=42, per_class=120))
        self.assertEqual(len(idx), 480)
        by_cls = Counter(rows[i]["stratum_code"] for i in idx)
        self.assertEqual(by_cls, {cls: 120 for cls in TECHNICAL_CLASSES})
        # Tiny source (size=4) must be capped at <= 4x = 16 exposures per epoch, never 60
        for cls in TECHNICAL_CLASSES:
            tiny_cnt = sum(1 for i in idx if rows[i]["stratum_code"] == cls and rows[i]["source"] == "tiny")
            self.assertLessEqual(tiny_cnt, 16)
            self.assertGreaterEqual(tiny_cnt, 8)

    def test_curated_run08_selections_match_visual_screening(self):
        self.assertEqual(len(HEALTHY_V2_ADMIT_INDICES), 56)
        self.assertEqual(len(OTHER_V2_ADMIT_INDICES), 40)
        self.assertEqual(len(LATE_V2_ADMIT_INDICES), 6)
        self.assertEqual([a for a, _, _ in ARCHITECTURES], [
            "mobilenet_v3_small", "mobilenet_v3_large", "resnet18", "efficientnet_b0",
        ])


if __name__ == "__main__":
    unittest.main()
