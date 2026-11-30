"""Unit tests for run-13 hard-negative curation, isolation, and 8/8 VAL DEC verification."""

from hashlib import sha256
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ml/src"))

from train_v150_run13 import CLASS_WEIGHTS_R13, HARD_NEG_EXCLUDE


class Run13Tests(unittest.TestCase):
    def test_run13_config_and_visual_exclusions(self):
        # Balanced early/late weights with boosted OTHER_CROP weight
        self.assertEqual(CLASS_WEIGHTS_R13[0], CLASS_WEIGHTS_R13[1])
        self.assertGreater(CLASS_WEIGHTS_R13[3], CLASS_WEIGHTS_R13[2])
        # Watermarks, blue studio, and flower-only bean shots excluded
        for bad_idx in (13, 14, 33, 40, 66, 75, 83, 84, 91):
            self.assertIn(bad_idx, HARD_NEG_EXCLUDE)
        self.assertEqual(len(HARD_NEG_EXCLUDE), 30)

    def test_run13_train_disjoint_and_soup_8_of_8_verified(self):
        root = Path(__file__).resolve().parents[2] / ".local/ml-v1.5.0-experiment"
        r13_train = root / "run-13/TRAIN.json"
        if not r13_train.exists():
            self.skipTest("Local run-13 artifacts not materialized in this environment")
        train_rows = json.loads(r13_train.read_text())
        train_shas = {r["sha256"] for r in train_rows}
        train_groups = {r["split_group"] for r in train_rows}
        for rel in (
            "run-05-heldout/VAL_CAL.json",
            "run-05-heldout/VAL_DEC.json",
            "field-val-comparison/frozen-val/VAL.json",
        ):
            val_rows = json.loads((root / rel).read_text())
            self.assertTrue(train_shas.isdisjoint({r["sha256"] for r in val_rows}), f"SHA overlap with {rel}")
            self.assertTrue(train_groups.isdisjoint({r["split_group"] for r in val_rows}), f"Group overlap with {rel}")

        soup_path = root / "run-13/soup_b0_r13.safetensors"
        res_path = root / "run-13/results.json"
        self.assertEqual(
            sha256(soup_path.read_bytes()).hexdigest(),
            "3371a4630bceb98d3e85bebe732f8ef2f4f747dd6e7cbe5f41b48485f8ba6a46",
        )
        res = json.loads(res_path.read_text())
        soup = res["candidates"]["soup_b0_r13"]
        self.assertEqual(soup["checks_passed"], 8)
        self.assertTrue(all(soup["val_dec"]["reference_checks"].values()))


if __name__ == "__main__":
    unittest.main()
