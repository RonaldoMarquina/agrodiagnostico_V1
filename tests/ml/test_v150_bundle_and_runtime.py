"""Unit tests for v1.5.0 frozen EfficientNet-B0 bundle loader and ai_inference CPU runtime."""

import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import uuid

from PIL import Image
import torch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ml/src"))
sys.path.insert(0, str(ROOT / "services/ai_inference"))
sys.path.insert(0, str(ROOT / "scripts"))

from agro_ml.v150_bundle import DEFAULT_SPEC, aspect_fit_image_to_tensor, load_v150_bundle, sha256_file
from app.v150_runtime import V150ModelInferenceAdapter
from app.worker import create_configured_inference_adapter
from run_v150_field_experiment import ASPECT_FIT, field_tensor

BUNDLE_PATH = ROOT / ".local/ml-v1.5.0-experiment/bundles/v1.5.0-soup-b0-r13/model-bundle.json"


def _png_bytes(size=(320, 240), color=(90, 140, 75)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


class V150BundleAndRuntimeTests(unittest.TestCase):
    def test_aspect_fit_preprocessing_matches_training_field_tensor(self):
        raw = _png_bytes((400, 250), (110, 150, 80))
        t_runtime = aspect_fit_image_to_tensor(raw, DEFAULT_SPEC)
        t_train = field_tensor(raw, "VAL", ASPECT_FIT)
        self.assertEqual(tuple(t_runtime.shape), (3, 224, 224))
        self.assertTrue(torch.allclose(t_runtime, t_train, atol=1e-6))

    def test_tampered_bundle_sha_rejected_fail_closed(self):
        if not BUNDLE_PATH.is_file():
            self.skipTest("Local v1.5.0 staged bundle not materialized")
        with self.assertRaises(ValueError):
            load_v150_bundle(BUNDLE_PATH, "0" * 64)

    def test_v150_real_mode_requires_real_inference_authorized_true(self):
        with patch.dict(
            os.environ,
            {
                "INFERENCE_MODE": "real",
                "REAL_INFERENCE_AUTHORIZED": "false",
                "MODEL_BUNDLE_FORMAT": "v150",
                "MODEL_BUNDLE_PATH": str(BUNDLE_PATH),
                "MODEL_BUNDLE_SHA256": "a" * 64,
                "ENABLE_SIMULATED_INFERENCE": "false",
            },
            clear=False,
        ):
            with self.assertRaises(RuntimeError):
                create_configured_inference_adapter()

    def test_staged_soup_b0_r13_loads_and_handles_negative_guards(self):
        if not BUNDLE_PATH.is_file():
            self.skipTest("Local v1.5.0 staged bundle not materialized")
        bsha = sha256_file(BUNDLE_PATH)
        adapter = V150ModelInferenceAdapter.from_bundle_file(BUNDLE_PATH, bsha)
        # Unsupported crop abstains before model
        r_maize = adapter.run_inference(uuid.uuid4(), _png_bytes(), identified_crop="MAIZE")
        self.assertEqual(r_maize["outcome"], "ABSTENTION")
        self.assertEqual(r_maize["reason_code"], "UNSUPPORTED_CROP")
        self.assertIsNone(r_maize["model_id"])
        # Corrupt bytes abstain before model
        r_bad = adapter.run_inference(uuid.uuid4(), b"not-an-image", identified_crop="POTATO")
        self.assertEqual(r_bad["outcome"], "ABSTENTION")
        self.assertEqual(r_bad["reason_code"], "BAD_IMAGE")
        self.assertIsNone(r_bad["model_id"])
        # Valid synthetic potato image returns a valid contract payload (both POTATO and AUTO/None)
        r_ok = adapter.run_inference(uuid.uuid4(), _png_bytes(), identified_crop="POTATO")
        self.assertIn(r_ok["outcome"], {"PREDICTION", "ABSTENTION"})
        self.assertEqual(r_ok["model_version"], "1.5.0-dev.13")
        r_auto = adapter.run_inference(uuid.uuid4(), _png_bytes(), identified_crop=None)
        self.assertIn(r_auto["outcome"], {"PREDICTION", "ABSTENTION"})
        self.assertEqual(r_auto["model_version"], "1.5.0-dev.13")

    def test_tampered_weights_inside_copy_rejected(self):
        if not BUNDLE_PATH.is_file():
            self.skipTest("Local v1.5.0 staged bundle not materialized")
        with tempfile.TemporaryDirectory() as tmp:
            dst = Path(tmp) / "bundle"
            dst.mkdir()
            for item in BUNDLE_PATH.parent.iterdir():
                if item.is_file():
                    (dst / item.name).write_bytes(item.read_bytes())
            # Flip 1 byte in weights.safetensors
            w = dst / "weights.safetensors"
            data = bytearray(w.read_bytes())
            data[-1] ^= 0xFF
            w.write_bytes(bytes(data))
            bsha = sha256_file(dst / "model-bundle.json")
            with self.assertRaises(ValueError):
                load_v150_bundle(dst / "model-bundle.json", bsha)


if __name__ == "__main__":
    unittest.main()
