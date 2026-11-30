"""Unit tests for run-11 Model Soup and the sealed EXTERNAL-v2 single-attempt evaluator."""

from hashlib import sha256
import json
from pathlib import Path
import sys
import tempfile
import unittest

import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ml/src"))

from evaluate_v150_external_clean_v2 import VISUAL_EXCLUDE_INDICES, evaluate_once_v2
from evaluate_v150_external_mobile import EARLY, HEALTHY, LATE, OTHER
from train_v150_run11 import INAT_EARLY_ADMIT, INAT_LATE_ADMIT, WIKI_EARLY_ADMIT, blend_states


def _sha(path: Path) -> str:
    return sha256(path.read_bytes()).hexdigest()


class Run11AndExternalV2Tests(unittest.TestCase):
    def test_blend_states_interpolates_floats_and_preserves_ints(self):
        s1 = {"w": torch.tensor([1.0, 2.0]), "n": torch.tensor(10)}
        s2 = {"w": torch.tensor([3.0, 6.0]), "n": torch.tensor(20)}
        out = blend_states([s1, s2], [0.25, 0.75])
        self.assertTrue(torch.allclose(out["w"], torch.tensor([2.5, 5.0])))
        self.assertEqual(int(out["n"].item()), 20)

    def test_run11_curated_exclusions_keep_non_potato_out(self):
        # I13 (Solanum nigrum), I36 (cottonwood), W02 (tomato) must stay excluded
        self.assertNotIn(13, INAT_EARLY_ADMIT)
        self.assertNotIn(36, INAT_EARLY_ADMIT)
        self.assertNotIn(2, WIKI_EARLY_ADMIT)
        self.assertEqual(len(INAT_EARLY_ADMIT), 10)
        self.assertEqual(len(WIKI_EARLY_ADMIT), 2)
        self.assertEqual(len(INAT_LATE_ADMIT), 9)

    def test_external_v2_visual_exclusions_cover_mislabeled_and_stock(self):
        # PlantDoc EARLY #5 (1024px-Phytophthora), #78 (YouTube banner), OTHER #91 (tea cup), HEALTHY #4 (tubers)
        self.assertIn(5, VISUAL_EXCLUDE_INDICES[EARLY])
        self.assertIn(78, VISUAL_EXCLUDE_INDICES[EARLY])
        self.assertIn(91, VISUAL_EXCLUDE_INDICES[OTHER])
        self.assertIn(4, VISUAL_EXCLUDE_INDICES[HEALTHY])
        self.assertIn(24, VISUAL_EXCLUDE_INDICES[LATE])

    def test_tampered_seal_v2_rejected_without_creating_attempt_lock(self):
        with tempfile.TemporaryDirectory() as tmp:
            sealed = Path(tmp) / "sealed"
            sealed.mkdir()
            (sealed / "seal.json").write_text(json.dumps({"purpose": "ACADEMIC_PILOT_EXTERNAL_ONLY"}) + "\n")
            bundle = Path(tmp) / "bundle.json"
            bundle.write_text("{}\n")
            with self.assertRaises(ValueError):
                evaluate_once_v2(sealed, bundle, "f" * 64)
            self.assertFalse((sealed / "attempt.json").exists())

    def test_existing_attempt_lock_blocks_second_run_on_real_external_v2_panel(self):
        root = Path(__file__).resolve().parents[2]
        sealed = root / ".local/ml-v1.5.0-experiment/external-v150-clean-v2/sealed"
        bundle = root / ".local/ml-v1.5.0-experiment/run-11/bundle.json"
        if not (sealed / "seal.json").exists() or not (sealed / "attempt.json").exists():
            self.skipTest("Local sealed external-v2 panel not materialized in this environment")
        with self.assertRaises(FileExistsError):
            evaluate_once_v2(sealed, bundle, _sha(sealed / "seal.json"))


if __name__ == "__main__":
    unittest.main()
