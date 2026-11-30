"""CPU inference adapter for frozen v1.5.0 4-class EfficientNet-B0 bundles.

Implements exact ASPECT_FIT_224_NEUTRAL_PAD preprocessing, temperature scaling,
and NON_PUBLISHABLE_ARGMAX_OR_LOW_CONFIDENCE abstention semantics conforming to
contracts/events/DiagnosisAnalyzed.v1.schema.json.
"""

from __future__ import annotations

import math
import multiprocessing
import os
from pathlib import Path
import time
from typing import Any
import uuid

import torch

from agro_ml.data.tensor_preprocessing import MAX_IMAGE_BYTES, TensorSpec
from agro_ml.v150_bundle import (
    TECHNICAL_CLASSES,
    aspect_fit_image_to_tensor,
    load_v150_bundle,
)


class V150ModelInferenceAdapter:
    """In-process fail-closed CPU adapter for frozen v1.5.0 EfficientNet-B0 bundles."""

    requires_identified_crop = True

    def __init__(self, model: torch.nn.Module, bundle: dict):
        self.model = model.cpu().eval()
        self.bundle = bundle
        self.spec = TensorSpec.from_dict({
            **bundle["preprocessing"],
            "min_dimension": bundle["rejection_components"]["min_dimension"],
            "max_dimension": bundle["rejection_components"]["max_dimension"],
        })
        self.temperature = float(bundle["calibration"]["parameters_per_class"]["TEMPERATURE"]["slope"])
        self.threshold = float(bundle["rejection_components"]["min_confidence_threshold"])
        self.allow_healthy_class = (
            os.environ.get("V150_ALLOW_HEALTHY_CLASS", "false").strip().lower() == "true"
        )
        self.healthy_threshold = float(os.environ.get("V150_HEALTHY_MIN_CONFIDENCE", "0.85"))
        if not (math.isfinite(self.temperature) and self.temperature > 0.0):
            raise ValueError("Invalid calibration temperature")
        if not (math.isfinite(self.healthy_threshold) and 0.5 <= self.healthy_threshold <= 1.0):
            raise ValueError("Invalid healthy confidence threshold")

    @classmethod
    def from_bundle_file(cls, path: Path, expected_sha256: str) -> "V150ModelInferenceAdapter":
        model, bundle, _cfg = load_v150_bundle(path, expected_sha256)
        return cls(model, bundle)

    @staticmethod
    def _abstain(
        reason: str,
        *,
        bundle: dict | None = None,
        inference_ms: int | None = None,
        crop_code: str | None = None,
    ) -> dict[str, Any]:
        return {
            "outcome": "ABSTENTION",
            "crop_code": crop_code,
            "class_code": None,
            "raw_score": None,
            "reason_code": reason,
            "model_id": bundle["model_id"] if bundle else None,
            "model_version": bundle["model_version"] if bundle else None,
            "dataset_version": bundle["dataset_version"] if bundle else None,
            "inference_ms": inference_ms,
        }

    def run_inference(
        self,
        diagnosis_id: uuid.UUID,
        image_bytes: bytes,
        *,
        identified_crop: str | None = None,
    ) -> dict[str, Any]:
        if identified_crop is not None and identified_crop != "POTATO":
            return self._abstain("UNSUPPORTED_CROP")
        try:
            tensor = aspect_fit_image_to_tensor(image_bytes, self.spec).unsqueeze(0)
        except ValueError:
            return self._abstain("BAD_IMAGE")

        started = time.perf_counter_ns()
        with torch.inference_mode():
            logits = self.model(tensor)[0]
            probs = torch.softmax(logits / self.temperature, dim=0).tolist()
        inference_ms = max(0, round((time.perf_counter_ns() - started) / 1_000_000))

        if len(probs) != 4 or any(not math.isfinite(v) for v in probs):
            raise ValueError("Salida del modelo v1.5.0 inválida")

        argmax = max(range(4), key=lambda i: probs[i])
        top_prob = float(probs[argmax])

        # Class 3 = OTHER_CROP -> reject as UNSUPPORTED_CROP
        if argmax == 3:
            return self._abstain("UNSUPPORTED_CROP", bundle=self.bundle, inference_ms=inference_ms)
        # Class 2 = POTATO_HEALTHY -> non-publishable by default; optional strict threshold in local demo
        if argmax == 2:
            if not self.allow_healthy_class or top_prob < self.healthy_threshold:
                return self._abstain(
                    "LOW_CONFIDENCE", bundle=self.bundle, inference_ms=inference_ms, crop_code="POTATO"
                )
            return {
                "outcome": "PREDICTION",
                "crop_code": "POTATO",
                "class_code": TECHNICAL_CLASSES[argmax],
                "raw_score": top_prob,
                "reason_code": None,
                "model_id": self.bundle["model_id"],
                "model_version": self.bundle["model_version"],
                "dataset_version": self.bundle["dataset_version"],
                "inference_ms": inference_ms,
            }
        # Classes 0/1 = publishable blights if calibrated probability >= threshold
        if top_prob < self.threshold:
            return self._abstain(
                "LOW_CONFIDENCE", bundle=self.bundle, inference_ms=inference_ms, crop_code="POTATO"
            )
        return {
            "outcome": "PREDICTION",
            "crop_code": "POTATO",
            "class_code": TECHNICAL_CLASSES[argmax],
            "raw_score": top_prob,
            "reason_code": None,
            "model_id": self.bundle["model_id"],
            "model_version": self.bundle["model_version"],
            "dataset_version": self.bundle["dataset_version"],
            "inference_ms": inference_ms,
        }


def _v150_inference_process(
    send,
    bundle_path: str,
    expected_sha256: str,
    diagnosis_id: uuid.UUID,
    image_bytes: bytes,
    identified_crop: str | None,
) -> None:
    try:
        adapter = V150ModelInferenceAdapter.from_bundle_file(Path(bundle_path), expected_sha256)
        send.send(("ok", adapter.run_inference(diagnosis_id, image_bytes, identified_crop=identified_crop)))
    except Exception:
        send.send(("error", "v1.5.0 inference process failed"))
    finally:
        send.close()


class BoundedV150InferenceAdapter:
    """Subprocess-bounded CPU adapter so over-budget inference never stalls lease heartbeats."""

    requires_identified_crop = True

    def __init__(self, bundle_path: Path, expected_sha256: str, timeout_seconds: float = 20.0):
        if not math.isfinite(timeout_seconds) or not 1 <= timeout_seconds <= 25:
            raise ValueError("v1.5.0 inference timeout must be within 1–25 seconds")
        # Fail closed at startup before subscribing to queues
        V150ModelInferenceAdapter.from_bundle_file(bundle_path, expected_sha256)
        self.bundle_path = Path(bundle_path)
        self.expected_sha256 = expected_sha256
        self.timeout_seconds = timeout_seconds

    def run_inference(
        self,
        diagnosis_id: uuid.UUID,
        image_bytes: bytes,
        *,
        identified_crop: str | None = None,
    ) -> dict[str, Any]:
        if identified_crop is not None and identified_crop != "POTATO":
            return V150ModelInferenceAdapter._abstain("UNSUPPORTED_CROP")
        if not isinstance(image_bytes, bytes) or not image_bytes or len(image_bytes) > MAX_IMAGE_BYTES:
            return V150ModelInferenceAdapter._abstain("BAD_IMAGE")

        context = multiprocessing.get_context("spawn")
        receive, send = context.Pipe(duplex=False)
        process = context.Process(
            target=_v150_inference_process,
            args=(send, str(self.bundle_path), self.expected_sha256, diagnosis_id, image_bytes, identified_crop),
            daemon=True,
        )
        try:
            process.start()
            send.close()
            if not receive.poll(self.timeout_seconds):
                raise TimeoutError("v1.5.0 inference exceeded its CPU wall-time budget")
            status, result = receive.recv()
            process.join(timeout=1)
            if status != "ok" or process.exitcode != 0:
                raise RuntimeError("v1.5.0 inference process failed")
            return result
        finally:
            if process.is_alive():
                process.terminate()
                process.join(timeout=2)
                if process.is_alive():
                    process.kill()
                    process.join(timeout=2)
            receive.close()
            send.close()
