from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ml/src"))

import torch
from build_v150_model_soup import make_soup
from train_v150_run10 import ARMS


class Run10BalancedConfigTests(unittest.TestCase):
    def test_both_arms_boost_early_and_late_equally_or_nearly_equally(self):
        self.assertEqual(len(ARMS), 2)
        for cfg in ARMS:
            w_e, w_l, w_h, w_o = cfg["class_weights"]
            self.assertGreater(w_e, w_h)
            self.assertGreater(w_l, w_h)
            self.assertLessEqual(abs(w_e - w_l), 0.05)

    def test_model_soup_interpolates_floating_weights_and_preserves_int_buffers(self):
        a = {"w": torch.tensor([1.0, 3.0]), "n": torch.tensor(10)}
        b = {"w": torch.tensor([5.0, 7.0]), "n": torch.tensor(20)}
        out = make_soup(a, b, 0.25)
        self.assertTrue(torch.allclose(out["w"], torch.tensor([4.0, 6.0])))
        self.assertEqual(int(out["n"]), 20)


if __name__ == "__main__":
    unittest.main()
