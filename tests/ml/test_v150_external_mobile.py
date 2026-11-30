"""Unit tests for the v1.5.0 academic EXTERNAL mobile single-attempt evaluator."""

from hashlib import sha256
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ml/src"))

from evaluate_v150_external_mobile import (
    ACADEMIC_G0_LIMITS,
    EARLY,
    HEALTHY,
    LATE,
    OTHER,
    compute_metrics,
    evaluate_once,
    evaluate_reference_checks,
)


def _file_sha(path: Path) -> str:
    return sha256(path.read_bytes()).hexdigest()


class ExternalMobileV150Test(unittest.TestCase):
    def test_metrics_and_reference_checks_pass_and_fail(self):
        rows = []
        preds = []
        # 50 early (45 TP, 5 abstained), 50 late (45 TP, 5 abstained), 50 healthy (50 abstained), 100 other (98 abstained, 2 FP)
        for i in range(50):
            rows.append({"stratum_code": EARLY, "source": "s1", "source_label": "E", "exif_model": "M1", "exif_day": "2024:12:13"})
            if i < 45:
                preds.append({"visible": EARLY, "argmax": EARLY, "probabilities": [0.92, 0.03, 0.03, 0.02], "abstention_cause": None})
            else:
                preds.append({"visible": "NO_CONCLUYENTE", "argmax": HEALTHY, "probabilities": [0.35, 0.05, 0.55, 0.05], "abstention_cause": "REJECT_CLASS_ARGMAX"})
        for i in range(50):
            rows.append({"stratum_code": LATE, "source": "s1", "source_label": "L", "exif_model": "M1", "exif_day": "2024:12:05"})
            if i < 45:
                preds.append({"visible": LATE, "argmax": LATE, "probabilities": [0.03, 0.92, 0.03, 0.02], "abstention_cause": None})
            else:
                preds.append({"visible": "NO_CONCLUYENTE", "argmax": OTHER, "probabilities": [0.05, 0.30, 0.05, 0.60], "abstention_cause": "REJECT_CLASS_ARGMAX"})
        for _ in range(50):
            rows.append({"stratum_code": HEALTHY, "source": "s1", "source_label": "H", "exif_model": "NO_EXIF", "exif_day": "NO_EXIF_DATE"})
            preds.append({"visible": "NO_CONCLUYENTE", "argmax": HEALTHY, "probabilities": [0.01, 0.01, 0.96, 0.02], "abstention_cause": "REJECT_CLASS_ARGMAX"})
        for i in range(100):
            rows.append({"stratum_code": OTHER, "source": "s2", "source_label": "O", "exif_model": "M2", "exif_day": "2026:07:25"})
            if i < 2:
                preds.append({"visible": EARLY, "argmax": EARLY, "probabilities": [0.60, 0.10, 0.10, 0.20], "abstention_cause": None})
            else:
                preds.append({"visible": "NO_CONCLUYENTE", "argmax": OTHER, "probabilities": [0.01, 0.01, 0.01, 0.97], "abstention_cause": "REJECT_CLASS_ARGMAX"})

        rep = compute_metrics(rows, preds)
        checks = evaluate_reference_checks(rep, ACADEMIC_G0_LIMITS)
        self.assertEqual(rep["per_class"][EARLY]["recall"]["numerator"], 45)
        self.assertEqual(rep["per_class"][EARLY]["recall"]["denominator"], 50)
        self.assertEqual(rep["per_class"][EARLY]["fp"], 2)
        self.assertEqual(rep["healthy_published"]["numerator"], 0)
        self.assertEqual(rep["other_published"]["numerator"], 2)
        self.assertEqual(rep["coverage_supported"]["numerator"], 90)
        self.assertEqual(rep["selective_error_supported"]["numerator"], 0)
        self.assertTrue(all(checks.values()), f"Expected all checks True, got {checks}")

        # Flip healthy false publications above 10% and verify check fails
        for idx in range(100, 106):
            preds[idx] = {"visible": LATE, "argmax": LATE, "probabilities": [0.05, 0.85, 0.05, 0.05], "abstention_cause": None}
        rep_fail = compute_metrics(rows, preds)
        checks_fail = evaluate_reference_checks(rep_fail, ACADEMIC_G0_LIMITS)
        self.assertFalse(checks_fail["healthy_false_publication"])

    def test_tampered_seal_rejected_before_attempt_lock(self):
        with tempfile.TemporaryDirectory() as tmp:
            sealed = Path(tmp) / "sealed"
            sealed.mkdir()
            (sealed / "seal.json").write_text(json.dumps({"purpose": "ACADEMIC_PILOT_EXTERNAL_ONLY"}) + "\n")
            bundle = Path(tmp) / "bundle.json"
            bundle.write_text("{}\n")
            with self.assertRaises(ValueError):
                evaluate_once(sealed, bundle, "0" * 64)
            self.assertFalse((sealed / "attempt.json").exists())

    def test_existing_attempt_lock_blocks_second_run_on_real_sealed_panel(self):
        root = Path(__file__).resolve().parents[2]
        sealed = root / ".local/ml-v1.5.0-experiment/external-v150-mobile/sealed"
        bundle = root / ".local/ml-v1.5.0-experiment/run-10-soup/bundle.json"
        if not (sealed / "seal.json").exists() or not (sealed / "attempt.json").exists():
            self.skipTest("Local sealed external panel not materialized in this environment")
        seal_sha = _file_sha(sealed / "seal.json")
        with self.assertRaises(FileExistsError):
            evaluate_once(sealed, bundle, seal_sha)


if __name__ == "__main__":
    unittest.main()
