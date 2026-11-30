"""Unit tests for run-12 balanced training configuration and dataset isolation."""

from hashlib import sha256
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ml/src"))

from train_v150_run12 import ARMS, EXPOSURES_PER_CLASS_R12, LABEL_SMOOTHING_R12


class Run12Tests(unittest.TestCase):
    def test_run12_arms_are_balanced_or_early_lifting(self):
        self.assertEqual(len(ARMS), 3)
        self.assertGreaterEqual(EXPOSURES_PER_CLASS_R12, 260)
        self.assertGreater(LABEL_SMOOTHING_R12, 0.0)
        by_name = {name: cw for name, _, cw in ARMS}
        # Balanced arm must have equal Early/Late weight
        self.assertEqual(by_name["effb0_r12_balanced"][0], by_name["effb0_r12_balanced"][1])
        # Early-lift arm must lift Early above Late to counter run-11 asymmetry
        self.assertGreater(by_name["effb0_r12_early_lift"][0], by_name["effb0_r12_early_lift"][1])

    def test_run12_train_is_disjoint_from_val_cal_val_dec_and_campo84(self):
        root = Path(__file__).resolve().parents[2] / ".local/ml-v1.5.0-experiment"
        r12_train = root / "run-12/TRAIN.json"
        if not r12_train.exists():
            self.skipTest("Local run-12 artifacts not materialized in this environment")
        train_rows = json.loads(r12_train.read_text())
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

        soup_path = root / "run-12/soup_r12_fine.safetensors"
        if soup_path.exists():
            self.assertEqual(
                sha256(soup_path.read_bytes()).hexdigest(),
                "8a53634470ca1bfbacde96d94c9f3c59824d25ac321134b9f282aa5225a1310a",
            )


if __name__ == "__main__":
    unittest.main()
