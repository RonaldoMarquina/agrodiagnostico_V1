import json
import io
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from collections import Counter

from PIL import Image
import torch

from scripts.run_v150_field_experiment import (
    ASPECT_FIT, SOURCE_ROLES, TECHNICAL_CLASSES, external, field_tensor, file_hash,
    prediction_trace, read_json, source_balanced_indices, train_scale_and_light, val_report,
    write_prediction_receipt,
)


def example(label, index):
    return {
        "image_id": str(index), "sha256": f"{index:064x}",
        "stratum_code": label, "split_group": f"group-{index}",
    }


class FieldExperimentTests(unittest.TestCase):
    def test_aspect_fit_adds_padding_and_matches_val_and_inference(self):
        image = Image.new("RGB", (400, 200), (255, 0, 0))
        payload = io.BytesIO()
        image.save(payload, "PNG")
        data = payload.getvalue()
        fitted = field_tensor(data, "VAL", ASPECT_FIT)
        self.assertEqual(tuple(fitted.shape), (3, 224, 224))
        self.assertTrue(torch.equal(fitted, field_tensor(data, "INFERENCE", ASPECT_FIT)))
        self.assertLess(float(fitted[:, 55].abs().max()), 0.02)
        self.assertGreater(float(fitted[0, 56, 0]), 2.0)
        self.assertGreater(float(field_tensor(data, "VAL")[0, 0, 0]), 2.0)

    def test_scale_and_illumination_are_reproducible_and_train_only(self):
        batch = torch.ones(2, 3, 16, 16)
        augmented = train_scale_and_light(batch, "TRAIN", torch.Generator().manual_seed(17))
        self.assertFalse(torch.equal(batch, augmented))
        self.assertTrue(torch.equal(
            augmented, train_scale_and_light(batch, "TRAIN", torch.Generator().manual_seed(17)),
        ))
        for split in ("VAL", "EXTERNAL", "INFERENCE"):
            with self.assertRaisesRegex(ValueError, "solo permitidos en TRAIN"):
                train_scale_and_light(batch, split, torch.Generator().manual_seed(17))

    def test_paired_sampler_matches_class_and_source_exposures(self):
        rows = [
            dict(stratum_code=label, source=source, split_group=group)
            for label in TECHNICAL_CLASSES
            for source, group in (("first", "one"), ("first", "two"), ("second", "three"))
        ]
        indices = source_balanced_indices(rows, 25)
        self.assertEqual(indices, source_balanced_indices(rows, 25))
        self.assertEqual(Counter((rows[i]["stratum_code"], rows[i]["source"]) for i in indices),
                         {(label, source): 40 for label in TECHNICAL_CLASSES
                          for source in ("first", "second")})

    def test_correct_argmax_below_threshold_counts_as_false_negative(self):
        early, late, healthy, other = TECHNICAL_CLASSES
        rows = [example(label, index) for index, label in enumerate(TECHNICAL_CLASSES)]
        logits = [[1, 0, 0, 0], [0, 4, 0, 0], [0, 0, 4, 0], [0, 0, 0, 4]]
        result = val_report(rows, logits, 1.0, 0.80)
        self.assertEqual(result["per_class"][early]["fn"], 1)
        self.assertEqual(result["per_class"][early]["recall"], 0.0)
        self.assertEqual(result["per_class"][late]["recall"], 1.0)
        self.assertEqual(result["macro_f1"], 0.5)
        self.assertEqual(result["abstention"], {"numerator": 3, "denominator": 4})
        trace = prediction_trace(rows[0], logits[0], 1.0, 0.80)
        self.assertEqual(trace["argmax"], early)
        self.assertEqual(trace["abstention_cause"], "BELOW_THRESHOLD")
        self.assertEqual(prediction_trace(rows[2], logits[2], 1, 0)["argmax"], healthy)
        self.assertEqual(prediction_trace(rows[3], logits[3], 1, 0)["argmax"], other)

    def test_receipt_preserves_logits_and_rejection_reason(self):
        early, _, _, other = TECHNICAL_CLASSES
        rows = [example(early, 1)]
        logits = [[0, 0, 0, 8]]
        with TemporaryDirectory() as temp:
            path = Path(temp) / "predictions.json"
            receipt = write_prediction_receipt(path, rows, logits, 0.5, 0.6)
            self.assertEqual(receipt["sha256"], file_hash(path))
            records = read_json(path)["predictions"]
            self.assertEqual(records[0]["logits"], logits[0])
            self.assertEqual(records[0]["argmax"], other)
            self.assertEqual(records[0]["visible"], "NO_CONCLUYENTE")
            self.assertEqual(records[0]["abstention_cause"], "REJECT_CLASS_ARGMAX")
            with self.assertRaisesRegex(ValueError, "incompletas"):
                write_prediction_receipt(path, rows, [], 0.5, 0.6)
            self.assertEqual(receipt["sha256"], file_hash(path))

    def test_resealed_development_source_blocks_before_model_load(self):
        source = "DigiGreen/Crop_Disease_Images"
        self.assertEqual(read_json(SOURCE_ROLES)["sources"][source]["role"],
                         "DEVELOPMENT_ERROR_ANALYSIS")
        with TemporaryDirectory() as temp:
            folder = Path(temp)
            manifest = folder / "manifest.json"
            manifest.write_text(json.dumps([{"source": source}]))
            seal = folder / "seal.json"
            seal.write_text(json.dumps({
                "purpose": "EXPLORATORY_EXTERNAL_ONLY",
                "bundle_sha256": "test-digest", "manifest_sha256": file_hash(manifest),
            }))
            with patch("scripts.run_v150_field_experiment.load_controlled") as load:
                with self.assertRaisesRegex(ValueError, "desarrollo"):
                    external(folder / "bundle.json", "test-digest", folder, file_hash(seal))
                load.assert_not_called()
            self.assertFalse((folder / "attempt.json").exists())
