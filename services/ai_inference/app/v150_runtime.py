"""CPU inference adapter for frozen v1.5.0 4-class EfficientNet-B0 bundles.

Implements exact ASPECT_FIT_224_NEUTRAL_PAD preprocessing, temperature scaling,
and NON_PUBLISHABLE_ARGMAX_OR_LOW_CONFIDENCE abstention semantics conforming to
contracts/events/DiagnosisAnalyzed.v1.schema.json.
"""

from __future__ import annotations

import atexit
import math
import multiprocessing
import os
from pathlib import Path
import threading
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


def _v150_persistent_worker(
    req_rx,
    res_tx,
    bundle_path: str,
    expected_sha256: str,
) -> None:
    try:
        try:
            torch.set_num_threads(max(1, min(2, os.cpu_count() or 1)))
        except Exception:
            pass
        adapter = V150ModelInferenceAdapter.from_bundle_file(Path(bundle_path), expected_sha256)
        res_tx.send(("ready", None))
    except Exception:
        try:
            res_tx.send(("init_error", "v1.5.0 inference worker failed to load bundle"))
        except Exception:
            pass
        return
    try:
        while True:
            try:
                payload = req_rx.recv()
            except EOFError:
                break
            if payload is None:
                break
            diagnosis_id, image_bytes, identified_crop = payload
            try:
                outcome = adapter.run_inference(
                    diagnosis_id,
                    image_bytes,
                    identified_crop=identified_crop,
                )
                res_tx.send(("ok", outcome))
            except Exception:
                res_tx.send(("error", "v1.5.0 inference process failed"))
    finally:
        try:
            req_rx.close()
        except Exception:
            pass
        try:
            res_tx.close()
        except Exception:
            pass


class BoundedV150InferenceAdapter:
    """Warm persistent subprocess CPU adapter bounded by wall-time budget.

    Keeps torch and the verified v1.5.0 EfficientNet-B0 weights warm in a dedicated
    isolated child process (~40ms/photo instead of ~12s per cold spawn) while still
    allowing strict kill+respawn if any request exceeds its CPU wall-time budget.
    """

    requires_identified_crop = True

    def __init__(self, bundle_path: Path, expected_sha256: str, timeout_seconds: float = 20.0):
        if not math.isfinite(timeout_seconds) or not 1 <= timeout_seconds <= 25:
            raise ValueError("v1.5.0 inference timeout must be within 1–25 seconds")
        self.bundle_path = Path(bundle_path)
        self.expected_sha256 = expected_sha256
        self.timeout_seconds = timeout_seconds
        self._lock = threading.Lock()
        self._process: Any = None
        self._req_tx: Any = None
        self._res_rx: Any = None
        # Fail closed at startup before subscribing to queues
        self._ensure_started()
        atexit.register(self.close)

    def _shutdown_process(self, *, force: bool = False) -> None:
        proc = self._process
        req_tx = self._req_tx
        res_rx = self._res_rx
        self._process = None
        self._req_tx = None
        self._res_rx = None

        if req_tx is not None:
            if not force:
                try:
                    req_tx.send(None)
                except Exception:
                    pass
            try:
                req_tx.close()
            except Exception:
                pass
        if res_rx is not None:
            try:
                res_rx.close()
            except Exception:
                pass
        if proc is not None:
            if not force:
                proc.join(timeout=2)
            if proc.is_alive():
                proc.terminate()
                proc.join(timeout=2)
                if proc.is_alive():
                    proc.kill()
                    proc.join(timeout=2)

    def close(self) -> None:
        with self._lock:
            self._shutdown_process(force=False)

    def _ensure_started(self) -> None:
        if self._process is not None and self._process.is_alive():
            return
        self._shutdown_process(force=True)
        context = multiprocessing.get_context("spawn")
        req_rx, req_tx = context.Pipe(duplex=False)
        res_rx, res_tx = context.Pipe(duplex=False)
        process = context.Process(
            target=_v150_persistent_worker,
            args=(req_rx, res_tx, str(self.bundle_path), self.expected_sha256),
            daemon=True,
        )
        process.start()
        req_rx.close()
        res_tx.close()
        self._process = process
        self._req_tx = req_tx
        self._res_rx = res_rx

        startup_budget = max(30.0, self.timeout_seconds * 2.0)
        if not res_rx.poll(startup_budget):
            self._shutdown_process(force=True)
            raise RuntimeError("v1.5.0 inference worker timed out during startup")
        try:
            status, detail = res_rx.recv()
        except (EOFError, OSError) as exc:
            self._shutdown_process(force=True)
            raise RuntimeError("v1.5.0 inference worker crashed during startup") from exc
        if status != "ready":
            self._shutdown_process(force=True)
            raise RuntimeError(str(detail or "v1.5.0 inference worker failed to initialize"))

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

        with self._lock:
            self._ensure_started()
            try:
                self._req_tx.send((diagnosis_id, image_bytes, identified_crop))
            except (BrokenPipeError, OSError) as exc:
                self._shutdown_process(force=True)
                raise RuntimeError("v1.5.0 inference process failed") from exc

            if not self._res_rx.poll(self.timeout_seconds):
                self._shutdown_process(force=True)
                raise TimeoutError("v1.5.0 inference exceeded its CPU wall-time budget")

            try:
                status, result = self._res_rx.recv()
            except (EOFError, OSError) as exc:
                self._shutdown_process(force=True)
                raise RuntimeError("v1.5.0 inference process failed") from exc

            if status != "ok":
                raise RuntimeError("v1.5.0 inference process failed")
            return result
