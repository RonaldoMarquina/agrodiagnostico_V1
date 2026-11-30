"""Immutable frozen bundle packaging and fail-closed loader for v1.5.0 EfficientNet-B0 candidates.

Does not modify legacy v1.2.0 pilot_release.py or tensor_preprocessing.py, preserving all
historical artifact checksums while conforming strictly to contracts/ml/model-bundle.v1.schema.json.
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import shutil
import sys
import uuid

import jsonschema
from PIL import Image, ImageOps
from safetensors.torch import load_file
import torch
from torch import nn
from torchvision.models import efficientnet_b0
from torchvision.transforms.functional import pil_to_tensor

from agro_ml.data.tensor_preprocessing import TensorSpec, decode_image_to_rgb

ROOT = Path(__file__).resolve().parents[3]
SCHEMA_PATH = ROOT / "contracts/ml/model-bundle.v1.schema.json"

TECHNICAL_CLASSES = (
    "POTATO_EARLY_BLIGHT",
    "POTATO_LATE_BLIGHT",
    "POTATO_HEALTHY",
    "OTHER_CROP",
)
PUBLISHABLE_CLASSES = ("POTATO_EARLY_BLIGHT", "POTATO_LATE_BLIGHT")
PREPROCESSING_RECIPE = "ASPECT_FIT_224_NEUTRAL_PAD"
DEFAULT_SPEC = TensorSpec(width=224, height=224, min_dimension=200, max_dimension=6000)


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _write_json(path: Path, payload: dict) -> None:
    path.write_text(json.dumps(payload, ensure_ascii=False, sort_keys=True, indent=2) + "\n", encoding="utf-8")


def aspect_fit_rgb_to_tensor(rgb: Image.Image, spec: TensorSpec) -> torch.Tensor:
    """Exact deterministic parity with run_v150_field_experiment.field_tensor(..., ASPECT_FIT)."""
    fill = tuple(round(255 * c) for c in spec.mean)
    fitted = ImageOps.contain(rgb, (spec.width, spec.height), Image.Resampling.BILINEAR)
    canvas = Image.new("RGB", (spec.width, spec.height), fill)
    canvas.paste(fitted, ((spec.width - fitted.width) // 2, (spec.height - fitted.height) // 2))
    tensor = pil_to_tensor(canvas).to(dtype=torch.float32) / 255.0
    mean = torch.tensor(spec.mean, dtype=torch.float32).view(3, 1, 1)
    std = torch.tensor(spec.std, dtype=torch.float32).view(3, 1, 1)
    out = (tensor - mean) / std
    if not bool(torch.isfinite(out).all()):
        raise ValueError("Tensor de inferencia contiene valores no finitos")
    return out


def aspect_fit_image_to_tensor(image_bytes: bytes, spec: TensorSpec) -> torch.Tensor:
    rgb, _ = decode_image_to_rgb(image_bytes, spec)
    return aspect_fit_rgb_to_tensor(rgb, spec)


def validate_finite_state(state: dict[str, torch.Tensor]) -> None:
    if not state or any(not bool(torch.isfinite(v).all()) for v in state.values()):
        raise ValueError("Pesos no finitos o ausentes")


def build_efficientnet_b0_cpu(num_classes: int = 4) -> nn.Module:
    model = efficientnet_b0(weights=None)
    model.classifier[-1] = nn.Linear(model.classifier[-1].in_features, num_classes)
    return model.cpu().eval()


def stage_v150_bundle(
    *,
    weights_src: Path,
    expected_weights_sha256: str,
    train_manifest_path: Path,
    val_dec_manifest_path: Path,
    run_results_path: Path,
    candidate_key: str,
    output_dir: Path,
    model_id: str = "agrodiagnostico-effnetb0-r13-cpu",
    model_version: str = "1.5.0-dev.13",
    dataset_version: str = "1.5.0-run13",
    overwrite: bool = False,
) -> dict:
    """Stage a schema-valid, immutable v1.5.0 EfficientNet-B0 bundle (PRE_EXTERNAL_FROZEN)."""
    if output_dir.exists():
        if not overwrite:
            raise FileExistsError(f"Bundle directory already exists: {output_dir}")
        shutil.rmtree(output_dir)

    if not weights_src.is_file() or sha256_file(weights_src) != expected_weights_sha256:
        raise ValueError("Source weights missing or SHA-256 mismatch")

    results = _load_json(run_results_path)
    cand = results["candidates"][candidate_key]
    if cand["weights_sha256"] != expected_weights_sha256:
        raise ValueError("Candidate weights_sha256 mismatch vs run results")
    if cand["architecture"] != "efficientnet_b0":
        raise ValueError(f"Unsupported architecture for v1.5.0 bundle: {cand['architecture']}")

    val_dec = cand["val_dec"]
    temperature = float(cand["temperature"])
    threshold = float(cand["threshold"])
    if not (math.isfinite(temperature) and temperature > 0.0) or not (0.0 < threshold < 1.0):
        raise ValueError("Invalid calibration temperature or confidence threshold")

    output_dir.mkdir(parents=True, mode=0o700)
    weights_dst = output_dir / "weights.safetensors"
    shutil.copyfile(weights_src, weights_dst)

    config_doc = {
        "cycle_version": "1.5.0",
        "candidate_key": candidate_key,
        "architecture": "efficientnet_b0",
        "num_classes": len(TECHNICAL_CLASSES),
        "technical_classes": list(TECHNICAL_CLASSES),
        "publishable_classes": list(PUBLISHABLE_CLASSES),
        "preprocessing_recipe": PREPROCESSING_RECIPE,
        "preprocessing": DEFAULT_SPEC.to_dict(),
        "soup_weights": cand.get("weights"),
        "cpu_latency_benchmark": cand.get("cpu_latency"),
    }
    calibration_doc = {
        "method": "TEMPERATURE_SCALING",
        "temperature": temperature,
        "selected_on": "VAL_CAL",
        "external_used": False,
    }
    thresholds_doc = {
        "min_confidence_threshold": threshold,
        "technical_reject_policy": "NON_PUBLISHABLE_ARGMAX_OR_LOW_CONFIDENCE",
        "selected_on": "VAL_DEC",
        "external_used": False,
    }
    protocol_doc = {
        "protocol_version": "1.4.1",
        "v150_cycle": "1.5.0",
        "release_status": "PRE_EXTERNAL_FROZEN",
        "g2_production_authorized": False,
        "scope": "ACADEMIC_DEVELOPMENT_AND_CONTROLLED_RUNTIME_VERIFICATION",
    }
    val_report_doc = {
        "candidate_key": candidate_key,
        "checks_passed": cand["checks_passed"],
        "val_dec": val_dec,
        "field84": cand["field84"],
        "source_results_sha256": sha256_file(run_results_path),
    }

    _write_json(output_dir / "config.json", config_doc)
    _write_json(output_dir / "calibration.json", calibration_doc)
    _write_json(output_dir / "thresholds.json", thresholds_doc)
    _write_json(output_dir / "protocol-g0.json", protocol_doc)
    _write_json(output_dir / "val-report.json", val_report_doc)

    freeze_doc = {
        "schema_version": 1,
        "cycle_version": "1.5.0",
        "candidate_key": candidate_key,
        "weights_sha256": sha256_file(weights_dst),
        "train_manifest_sha256": sha256_file(train_manifest_path),
        "val_manifest_sha256": sha256_file(val_dec_manifest_path),
        "preprocessing_code_sha256": sha256_file(Path(__file__).resolve()),
        "dependency_lock_sha256": sha256_file(ROOT / "ml/uv.lock"),
        "frozen_at": datetime.now(timezone.utc).isoformat(),
        "production_authorized": False,
    }
    _write_json(output_dir / "freeze.json", freeze_doc)

    bundle_id = str(
        uuid.uuid5(
            uuid.NAMESPACE_URL,
            f"{model_id}:{model_version}:{expected_weights_sha256}:{sha256_file(output_dir / 'freeze.json')}",
        )
    )
    bundle = {
        "schema_version": 1,
        "bundle_id": bundle_id,
        "model_id": model_id,
        "model_version": model_version,
        "dataset_version": dataset_version,
        "architecture": "efficientnet_b0",
        "weights": {
            "filename": "weights.safetensors",
            "sha256": sha256_file(weights_dst),
            "format": "safetensors",
            "size_bytes": weights_dst.stat().st_size,
        },
        "manifest_checksums": {
            "train_manifest_sha256": sha256_file(train_manifest_path),
            "val_manifest_sha256": sha256_file(val_dec_manifest_path),
        },
        "artifact_checksums": {
            "config_sha256": sha256_file(output_dir / "config.json"),
            "calibration_sha256": sha256_file(output_dir / "calibration.json"),
            "thresholds_sha256": sha256_file(output_dir / "thresholds.json"),
            "protocol_sha256": sha256_file(output_dir / "protocol-g0.json"),
            "freeze_sha256": sha256_file(output_dir / "freeze.json"),
            "val_report_sha256": sha256_file(output_dir / "val-report.json"),
            "preprocessing_code_sha256": sha256_file(Path(__file__).resolve()),
            "dependency_lock_sha256": sha256_file(ROOT / "ml/uv.lock"),
        },
        "class_map": {
            "0": {"class_code": "POTATO_EARLY_BLIGHT", "crop_code": "POTATO"},
            "1": {"class_code": "POTATO_LATE_BLIGHT", "crop_code": "POTATO"},
            "2": {"class_code": "POTATO_HEALTHY", "crop_code": "POTATO"},
            "3": {"class_code": "OTHER_CROP", "crop_code": "OTHER"},
        },
        "publishable_classes": ["POTATO_EARLY_BLIGHT", "POTATO_LATE_BLIGHT"],
        "preprocessing": {
            key: DEFAULT_SPEC.to_dict()[key]
            for key in ("input_size", "channels", "color_space", "mean", "std")
        },
        "rejection_components": {
            "min_confidence_threshold": threshold,
            "identified_crop_required": "POTATO",
            "technical_reject_policy": "NON_PUBLISHABLE_ARGMAX_OR_LOW_CONFIDENCE",
            "min_dimension": DEFAULT_SPEC.min_dimension,
            "max_dimension": DEFAULT_SPEC.max_dimension,
        },
        "calibration": {
            "method": "TEMPERATURE_SCALING",
            "parameters_per_class": {
                "TEMPERATURE": {"slope": temperature, "intercept": 0.0},
            },
        },
        "runtime_environment": {
            "python_version": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
            "framework": "pytorch",
            "framework_version": torch.__version__,
            "target_device": "cpu",
        },
        "governance": {
            "g0_protocol_version": "1.4.1",
            "release_status": "PRE_EXTERNAL_FROZEN",
        },
    }

    jsonschema.Draft202012Validator(
        _load_json(SCHEMA_PATH), format_checker=jsonschema.FormatChecker()
    ).validate(bundle)
    bundle_path = output_dir / "model-bundle.json"
    _write_json(bundle_path, bundle)

    bundle_sha = sha256_file(bundle_path)
    # Fail-closed independent reload verification right after staging
    load_v150_bundle(bundle_path, bundle_sha)
    return {
        "bundle_path": str(bundle_path),
        "bundle_sha256": bundle_sha,
        "weights_sha256": bundle["weights"]["sha256"],
        "model_id": model_id,
        "model_version": model_version,
        "temperature": temperature,
        "threshold": threshold,
        "release_status": bundle["governance"]["release_status"],
    }


def load_v150_bundle(bundle_path: Path, expected_bundle_sha256: str) -> tuple[nn.Module, dict, dict]:
    """Independent fail-closed load and verification of a frozen v1.5.0 EfficientNet-B0 bundle."""
    bpath = Path(bundle_path)
    directory = bpath.parent.resolve(strict=True)
    if bpath.is_symlink() or not bpath.is_file() or sha256_file(bpath) != expected_bundle_sha256:
        raise ValueError("SHA-256 de bundle v1.5.0 no coincide o archivo inválido")

    bundle = _load_json(bpath)
    jsonschema.Draft202012Validator(
        _load_json(SCHEMA_PATH), format_checker=jsonschema.FormatChecker()
    ).validate(bundle)

    if (
        bundle["architecture"] != "efficientnet_b0"
        or bundle["weights"]["format"] != "safetensors"
        or bundle["rejection_components"]["identified_crop_required"] != "POTATO"
        or bundle["rejection_components"]["technical_reject_policy"] != "NON_PUBLISHABLE_ARGMAX_OR_LOW_CONFIDENCE"
        or bundle["calibration"]["method"] != "TEMPERATURE_SCALING"
        or bundle["runtime_environment"]["framework"] != "pytorch"
        or bundle["runtime_environment"]["target_device"] != "cpu"
    ):
        raise ValueError("Contrato de bundle v1.5.0 incompatible")

    filename = bundle["weights"]["filename"]
    if "/" in filename or "\\" in filename or ".." in filename or not filename.endswith(".safetensors"):
        raise ValueError("Nombre de archivo de pesos inseguro o inválido")

    checks = {
        filename: bundle["weights"]["sha256"],
        "config.json": bundle["artifact_checksums"]["config_sha256"],
        "calibration.json": bundle["artifact_checksums"]["calibration_sha256"],
        "thresholds.json": bundle["artifact_checksums"]["thresholds_sha256"],
        "protocol-g0.json": bundle["artifact_checksums"]["protocol_sha256"],
        "freeze.json": bundle["artifact_checksums"]["freeze_sha256"],
        "val-report.json": bundle["artifact_checksums"]["val_report_sha256"],
    }
    for name, expected in checks.items():
        target = directory / name
        if (
            target.is_symlink()
            or not target.is_file()
            or target.resolve().parent != directory
            or sha256_file(target) != expected
        ):
            raise ValueError(f"Componente ausente o alterado: {name}")

    weights_path = directory / filename
    if weights_path.stat().st_size != bundle["weights"]["size_bytes"]:
        raise ValueError("Tamaño de pesos no coincide con el bundle")

    config_doc = _load_json(directory / "config.json")
    cal_doc = _load_json(directory / "calibration.json")
    thr_doc = _load_json(directory / "thresholds.json")
    if (
        config_doc.get("preprocessing_recipe") != PREPROCESSING_RECIPE
        or float(cal_doc["temperature"]) != float(bundle["calibration"]["parameters_per_class"]["TEMPERATURE"]["slope"])
        or float(thr_doc["min_confidence_threshold"]) != float(bundle["rejection_components"]["min_confidence_threshold"])
    ):
        raise ValueError("Metadatos de calibración, umbral o receta inconsistentes")

    state = load_file(str(weights_path), device="cpu")
    validate_finite_state(state)
    model = build_efficientnet_b0_cpu(num_classes=len(TECHNICAL_CLASSES))
    model.load_state_dict(state, strict=True)
    model.eval()
    with torch.inference_mode():
        probe = model(torch.zeros((1, 3, 224, 224), dtype=torch.float32))
    if tuple(probe.shape) != (1, len(TECHNICAL_CLASSES)) or not bool(torch.isfinite(probe).all()):
        raise ValueError("Fallo de verificación forward en carga independiente")
    return model, bundle, config_doc
