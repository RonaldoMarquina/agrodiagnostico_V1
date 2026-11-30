"""Freeze soup_a35 bundle, seal the 250-image academic EXTERNAL mobile panel, and run a single-attempt evaluation."""

import argparse
from collections import Counter, defaultdict
from dataclasses import asdict
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import resource
import statistics
import time

from safetensors.torch import load_file
import torch
from torchvision import models

from agro_ml.v141_training import TECHNICAL_CLASSES
from run_v150_field_experiment import (
    ASPECT_FIT, SPEC, file_hash, field_tensor, prediction_trace, read_json, score, write_json,
)

EARLY, LATE, HEALTHY, OTHER = TECHNICAL_CLASSES
VISIBLE_OUTPUTS = (EARLY, LATE, "NO_CONCLUYENTE")

SOUP_A35_SHA = "6e420e4964e35914260073ca370e7cc43a31c852a7987c1eb9a54ca715ef0993"
SOUP_A35_TEMP = 0.50
SOUP_A35_THR = 0.40

# Objective visual-screening exclusions determined from pre-inference contact-sheet review:
# - Non-native cropped frames in EARLYBLT/LATEBLT where native captures are 4000x3000 / 3000x3000 / 4160x1920
# - Visually identical consecutive same-leaf bursts in LATEBLT_6.zip (67-image ZIP)
VISUAL_EXCLUSIONS = {
    "EARLYBLT_2/Earlyblt592.JPG": "NON_NATIVE_CROPPED_FRAME",
    "LATEBLT_5/Lateblt4793.jpg": "NON_NATIVE_CROPPED_FRAME",
    "LATEBLT_5/Lateblt4876.jpg": "NON_NATIVE_CROPPED_FRAME",
    "LATEBLT_5/Lateblt4959.jpg": "NON_NATIVE_CROPPED_FRAME",
    "LATEBLT_6/Lateblt5009.jpg": "BURST_SAME_LEAF_VISUAL_DUPLICATE",
    "LATEBLT_6/Lateblt5015.jpg": "BURST_SAME_LEAF_VISUAL_DUPLICATE",
    "LATEBLT_6/Lateblt5021.jpg": "BURST_SAME_LEAF_VISUAL_DUPLICATE",
    "LATEBLT_6/Lateblt5037.jpg": "BURST_SAME_LEAF_VISUAL_DUPLICATE",
    "LATEBLT_6/Lateblt5065.jpg": "BURST_SAME_LEAF_VISUAL_DUPLICATE",
}

ACADEMIC_G0_LIMITS = {
    "macro_f1_min": 0.75,
    "early_recall_min": 0.76,
    "late_recall_min": 0.76,
    "coverage_supported_min": 0.70,
    "selective_error_supported_max": 0.10,
    "healthy_false_publication_max": 0.10,
    "other_false_publication_max": 0.05,
    "ece_supported_max": 0.10,
}

TARGET_COUNTS = {
    EARLY: 50,
    LATE: 50,
    HEALTHY: 50,
    OTHER: 100,
}


def ratio(numerator: int, denominator: int) -> dict:
    return {
        "numerator": numerator,
        "denominator": denominator,
        "rate": (numerator / denominator) if denominator else None,
    }


def load_efficientnet_b0_bundle(bundle_path: Path, expected_bundle_sha: str | None = None):
    actual_sha = file_hash(bundle_path)
    if expected_bundle_sha and actual_sha != expected_bundle_sha:
        raise ValueError(f"Bundle SHA-256 mismatch: {actual_sha} != {expected_bundle_sha}")
    bundle = read_json(bundle_path)
    if bundle.get("architecture") != "efficientnet_b0":
        raise ValueError(f"Unsupported architecture: {bundle.get('architecture')}")
    if bundle.get("preprocessing_recipe") != ASPECT_FIT:
        raise ValueError(f"Unexpected preprocessing_recipe: {bundle.get('preprocessing_recipe')}")
    if list(bundle.get("class_map", [])) != list(TECHNICAL_CLASSES):
        raise ValueError("Class map mismatch")
    if bundle.get("production_authorized") is not False:
        raise ValueError("Frozen bundle must keep production_authorized=false")
    weights_path = bundle_path.parent / bundle["weights_file"]
    if file_hash(weights_path) != bundle["weights_sha256"]:
        raise ValueError("Weights SHA-256 mismatch")

    model = models.efficientnet_b0(weights=None)
    model.classifier[-1] = torch.nn.Linear(model.classifier[-1].in_features, len(TECHNICAL_CLASSES))
    state = load_file(str(weights_path))
    model.load_state_dict(state, strict=True)
    model.eval()
    return model, bundle, actual_sha


def freeze_bundle(soup_dir: Path) -> dict:
    weights_path = soup_dir / "soup_a35.safetensors"
    results_path = soup_dir / "results.json"
    if file_hash(weights_path) != SOUP_A35_SHA:
        raise ValueError("soup_a35.safetensors SHA-256 mismatch")
    results = read_json(results_path)
    s35 = results["soups"]["soup_a35"]
    if s35["weights_sha256"] != SOUP_A35_SHA:
        raise ValueError("results.json soup_a35 weights_sha256 mismatch")
    if float(s35["temperature"]) != SOUP_A35_TEMP or float(s35["threshold"]) != SOUP_A35_THR:
        raise ValueError("soup_a35 temperature/threshold mismatch vs results.json")

    bundle = {
        "bundle_id": "v1.5.0-dev-soup-a35-efficientnet-b0",
        "architecture": "efficientnet_b0",
        "weights_file": "soup_a35.safetensors",
        "weights_sha256": SOUP_A35_SHA,
        "source_results_file": str(results_path),
        "source_results_sha256": file_hash(results_path),
        "selection_basis": "VAL_DEC_ONLY_AND_FIELD84_DEVELOPMENT_WINNER",
        "preprocessing_recipe": ASPECT_FIT,
        "preprocessing": asdict(SPEC),
        "temperature": SOUP_A35_TEMP,
        "threshold": SOUP_A35_THR,
        "class_map": list(TECHNICAL_CLASSES),
        "g2_credit": False,
        "production_authorized": False,
        "frozen_utc": datetime.now(timezone.utc).isoformat(),
    }
    bundle_path = soup_dir / "bundle.json"
    write_json(bundle_path, bundle)
    # Independent reload + dummy forward validation
    model, loaded, bsha = load_efficientnet_b0_bundle(bundle_path)
    with torch.no_grad():
        out = model(torch.zeros((1, 3, 224, 224), dtype=torch.float32))
    if tuple(out.shape) != (1, len(TECHNICAL_CLASSES)) or not torch.isfinite(out).all():
        raise ValueError("Independent model reload failed sanity check")
    return {"bundle_path": str(bundle_path), "bundle_sha256": bsha, "weights_sha256": loaded["weights_sha256"]}


def deterministic_evenly_spaced(items: list[dict], target: int) -> tuple[list[dict], list[dict]]:
    ordered = sorted(items, key=lambda r: (r.get("archive_key", ""), r.get("archive_member", ""), r["sha256"]))
    if len(ordered) < target:
        raise ValueError(f"Insufficient eligible items: {len(ordered)} < {target}")
    if len(ordered) == target:
        return ordered, []
    step = len(ordered) / target
    chosen_idx = set()
    for i in range(target):
        idx = min(len(ordered) - 1, int(round((i + 0.5) * step)))
        while idx in chosen_idx and idx + 1 < len(ordered):
            idx += 1
        while idx in chosen_idx and idx - 1 >= 0:
            idx -= 1
        chosen_idx.add(idx)
    chosen = [ordered[i] for i in sorted(chosen_idx)]
    rest = [ordered[i] for i in range(len(ordered)) if i not in chosen_idx]
    return chosen, rest


def seal_panel(work_dir: Path, bundle_path: Path, expected_bundle_sha: str) -> dict:
    _, bundle, bsha = load_efficientnet_b0_bundle(bundle_path, expected_bundle_sha)
    audit_in = read_json(work_dir / "preflight-audit.json")
    summary_in = read_json(work_dir / "preflight-summary.json")

    sealed_dir = work_dir / "sealed"
    photos_dir = sealed_dir / "photos"
    if (sealed_dir / "attempt.json").exists():
        raise FileExistsError("Refusing to re-seal a panel that already has attempt.json")
    sealed_dir.mkdir(parents=True, exist_ok=True)
    photos_dir.mkdir(parents=True, exist_ok=True)

    eligible_by_stratum = defaultdict(list)
    final_audit = []

    for row in audit_in:
        r = dict(row)
        if r.get("preflight_status") != "PREFLIGHT_PASS":
            r["admission"] = "EXCLUDED"
            r["admission_reason"] = r.get("exclude_reason", "PREFLIGHT_EXCLUDED")
            final_audit.append(r)
            continue
        vis_exc = VISUAL_EXCLUSIONS.get(r["archive_member"])
        if vis_exc:
            r["admission"] = "EXCLUDED"
            r["admission_reason"] = vis_exc
            final_audit.append(r)
            continue
        eligible_by_stratum[r["stratum_code"]].append(r)

    admitted = []
    for stratum in (EARLY, LATE, HEALTHY):
        chosen, surplus = deterministic_evenly_spaced(eligible_by_stratum[stratum], TARGET_COUNTS[stratum])
        for r in chosen:
            r["admission"] = "ADMITTED_ACADEMIC_EXTERNAL"
            r["admission_reason"] = "PREFLIGHT_AND_VISUAL_SCREEN_PASS"
            admitted.append(r)
            final_audit.append(r)
        for r in surplus:
            r["admission"] = "EXCLUDED"
            r["admission_reason"] = "SURPLUS_DETERMINISTIC_QUOTA"
            final_audit.append(r)

    # OTHER_CROP: strictly 25 unique Specimen_IDs per Pineapple subclass (100 unique specimens)
    other_by_sub = defaultdict(list)
    for r in eligible_by_stratum[OTHER]:
        other_by_sub[r["source_label"]].append(r)
    if len(other_by_sub) != 4:
        raise ValueError(f"Expected 4 Pineapple subclasses, got {sorted(other_by_sub)}")
    for sub in sorted(other_by_sub):
        chosen, surplus = deterministic_evenly_spaced(other_by_sub[sub], 25)
        for r in chosen:
            r["admission"] = "ADMITTED_ACADEMIC_EXTERNAL"
            r["admission_reason"] = "UNIQUE_SPECIMEN_PREFLIGHT_AND_VISUAL_SCREEN_PASS"
            admitted.append(r)
            final_audit.append(r)
        for r in surplus:
            r["admission"] = "EXCLUDED"
            r["admission_reason"] = "SURPLUS_DETERMINISTIC_QUOTA"
            final_audit.append(r)

    # Verify strict uniqueness of Specimen_IDs in OTHER_CROP and SHA-256 across all 250
    other_specs = [r["specimen_id"] for r in admitted if r["stratum_code"] == OTHER]
    if len(set(other_specs)) != 100:
        raise ValueError(f"Expected 100 unique OTHER_CROP Specimen_IDs, got {len(set(other_specs))}")
    if len({r["sha256"] for r in admitted}) != sum(TARGET_COUNTS.values()):
        raise ValueError("Duplicate SHA-256 or wrong total count in admitted panel")

    # Materialize immutable manifest rows and copy verified image bytes
    manifest_rows = []
    for r in sorted(admitted, key=lambda x: (x["stratum_code"], x["source"], x["archive_key"], x["archive_member"])):
        src_file = work_dir / r["local_relpath"]
        raw = src_file.read_bytes()
        if sha256(raw).hexdigest() != r["sha256"]:
            raise ValueError(f"Image bytes changed for {r['archive_member']}")
        dst_file = photos_dir / f"{r['sha256']}.jpg"
        dst_file.write_bytes(raw)

        if r["source"] == "10.5281/zenodo.21893516":
            split_group = f"z21893516:{r['specimen_id']}"
            group_basis = "VERIFIED_UNIQUE_SPECIMEN_ID_FROM_METADATA_CSV"
            label_review = "METADATA_CSV_ORIGINAL_NON_AUGMENTED_AND_VISUAL_SCREEN"
        else:
            cam = r.get("exif_model") or "NO_EXIF"
            day = r.get("exif_day") or "NO_EXIF_DATE"
            split_group = f"z17553016:{r['archive_key']}:{cam}:{day}"
            group_basis = "ARCHIVE_CAMERA_DATE_BLOCK_NO_PLANT_ID"
            label_review = "PUBLISHER_ARCHIVE_CLASS_AND_VISUAL_SCREEN; NO_ETIOLOGICAL_CONFIRMATION"

        manifest_rows.append({
            "image_id": f"{r['source']}:{r['archive_member']}",
            "source": r["source"],
            "url": r["url"],
            "license": r["license"],
            "license_evidence_url": r["license_evidence_url"],
            "attribution": r["attribution"],
            "archive_key": r["archive_key"],
            "archive_checksum": r["archive_checksum"],
            "archive_member": r["archive_member"],
            "member_crc32": r["member_crc32"],
            "stratum_code": r["stratum_code"],
            "source_label": r["source_label"],
            "specimen_id": r.get("specimen_id"),
            "exif_model": r.get("exif_model") or r.get("camera_csv") or "NO_EXIF",
            "exif_day": r.get("exif_day") or "NO_EXIF_DATE",
            "split": "EXTERNAL",
            "split_group": split_group,
            "group_basis": group_basis,
            "label_review": label_review,
            "admission": r["admission"],
            "sha256": r["sha256"],
            "dhash": r["dhash"],
            "preflight": r["preflight"],
        })

    manifest_path = sealed_dir / "manifest.json"
    audit_path = sealed_dir / "audit.json"
    seal_path = sealed_dir / "seal.json"
    write_json(manifest_path, manifest_rows)
    write_json(audit_path, final_audit)

    counts = dict(Counter(r["stratum_code"] for r in manifest_rows))
    if counts != TARGET_COUNTS:
        raise ValueError(f"Unexpected counts: {counts}")

    seal = {
        "panel_id": "v1.5.0-external-mobile-250",
        "purpose": "ACADEMIC_PILOT_EXTERNAL_ONLY",
        "g2_production_credit": False,
        "production_authorized": False,
        "sources": {
            "potato": "10.5281/zenodo.17553016",
            "other_crop": "10.5281/zenodo.21893516",
        },
        "scope_caveats": [
            "10.5281/zenodo.17553016 (campaña dic-2024 SOG04/SM-A115F) comparte institución y región (Mbeya, Tanzania) con 10.5281/zenodo.8286529 (2022-2023 SM-A032F) y carece de ID de planta por archivo.",
            "HEALTHY_1..6.zip de 10.5281/zenodo.17553016 carecen de EXIF y presentan dimensiones recortadas; se verificaron 0 colisiones SHA-256 y 0 colisiones dHash<=6 frente a todos los manifiestos de desarrollo/históricos/Lemberge.",
            "10.5281/zenodo.21893516 aporta 100 especímenes físicos únicos verificados por Specimen_ID en Kerala, India (25 sanas + 75 enfermas de piña).",
            "Evaluación académica de intento único; NO autoriza producción ni reemplaza G2 productivo en zona objetivo (Perú/Andes).",
        ],
        "bundle_id": bundle["bundle_id"],
        "bundle_sha256": bsha,
        "architecture": bundle["architecture"],
        "weights_sha256": bundle["weights_sha256"],
        "temperature": bundle["temperature"],
        "threshold": bundle["threshold"],
        "preprocessing_recipe": bundle["preprocessing_recipe"],
        "preprocessing": bundle["preprocessing"],
        "class_map": bundle["class_map"],
        "counts": counts,
        "other_crop_unique_specimens": len(other_specs),
        "reference_limits": ACADEMIC_G0_LIMITS,
        "manifest_sha256": file_hash(manifest_path),
        "audit_sha256": file_hash(audit_path),
        "control_manifest_sha256": summary_in["control_manifest_sha256"],
        "excluded_summary": dict(Counter(r["admission_reason"] for r in final_audit if r["admission"] == "EXCLUDED")),
        "sealed_utc": datetime.now(timezone.utc).isoformat(),
    }
    write_json(seal_path, seal)
    return {"seal_path": str(seal_path), "seal_sha256": file_hash(seal_path), "counts": counts}


def compute_calibration(rows: list[dict], predictions: list[dict], n_bins: int = 10) -> dict:
    """Compute Brier score and ECE (10 bins) for multiclass and supported diseased predictions."""
    # 1. Supported diseased confidence calibration (top probability vs exact disease hit on accepted supported samples)
    sup_pairs = []
    # 2. Full 4-class multiclass Brier & top-1 confidence ECE across all 250 samples
    mc_brier_sum = 0.0
    mc_pairs = []

    for r, p in zip(rows, predictions, strict=True):
        truth = r["stratum_code"]
        raw_probs = p["probabilities"]
        probs = (
            raw_probs
            if isinstance(raw_probs, dict)
            else dict(zip(TECHNICAL_CLASSES, raw_probs, strict=True))
        )
        for c in TECHNICAL_CLASSES:
            y = 1.0 if c == truth else 0.0
            mc_brier_sum += (probs[c] - y) ** 2
        top_cls = p["argmax"]
        top_prob = probs[top_cls]
        mc_pairs.append((top_prob, 1.0 if top_cls == truth else 0.0))
        if p["visible"] in (EARLY, LATE):
            pub_cls = p["visible"]
            sup_pairs.append((probs[pub_cls], 1.0 if truth == pub_cls else 0.0))

    def ece_and_brier(pairs: list[tuple[float, float]]) -> dict:
        if not pairs:
            return {"n": 0, "ece": None, "brier": None}
        brier = sum((conf - acc) ** 2 for conf, acc in pairs) / len(pairs)
        ece = 0.0
        for b in range(n_bins):
            lo, hi = b / n_bins, (b + 1) / n_bins
            bucket = [
                (c, a) for c, a in pairs
                if ((lo <= c <= hi) if b == n_bins - 1 else (lo <= c < hi))
            ]
            if not bucket:
                continue
            avg_c = sum(c for c, _ in bucket) / len(bucket)
            avg_a = sum(a for _, a in bucket) / len(bucket)
            ece += (len(bucket) / len(pairs)) * abs(avg_a - avg_c)
        return {"n": len(pairs), "ece": round(ece, 6), "brier": round(brier, 6)}

    mc_stats = ece_and_brier(mc_pairs)
    pub_stats = ece_and_brier(sup_pairs)
    return {
        "published_calibration": pub_stats,
        "multiclass_top1_calibration": mc_stats,
        "multiclass_brier_score": round(mc_brier_sum / len(rows), 6) if rows else None,
    }


def compute_metrics(rows: list[dict], predictions: list[dict]) -> dict:
    matrix = {label: dict.fromkeys(VISIBLE_OUTPUTS, 0) for label in TECHNICAL_CLASSES}
    argmax_matrix = {label: dict.fromkeys(TECHNICAL_CLASSES, 0) for label in TECHNICAL_CLASSES}
    abstention_causes = Counter()

    for r, p in zip(rows, predictions, strict=True):
        truth = r["stratum_code"]
        matrix[truth][p["visible"]] += 1
        argmax_matrix[truth][p["argmax"]] += 1
        if p["visible"] == "NO_CONCLUYENTE":
            abstention_causes[p.get("abstention_cause") or "UNSPECIFIED"] += 1

    published_total = sum(matrix[t][o] for t in TECHNICAL_CLASSES for o in (EARLY, LATE))
    correct_published = matrix[EARLY][EARLY] + matrix[LATE][LATE]
    supported_total = sum(sum(matrix[t].values()) for t in (EARLY, LATE))
    supported_published = sum(matrix[t][o] for t in (EARLY, LATE) for o in (EARLY, LATE))

    per_class = {}
    f1s = []
    for cls in (EARLY, LATE):
        support = sum(matrix[cls].values())
        tp = matrix[cls][cls]
        fp = sum(matrix[t][cls] for t in TECHNICAL_CLASSES if t != cls)
        fn = support - tp
        prec = ratio(tp, tp + fp)
        rec = ratio(tp, support)
        f1 = ratio(2 * tp, 2 * tp + fp + fn) if support else ratio(0, 0)
        if f1["rate"] is not None:
            f1s.append(f1["rate"])
        per_class[cls] = {"tp": tp, "fp": fp, "fn": fn, "support": support, "precision": prec, "recall": rec, "f1": f1}

    macro_f1 = (sum(f1s) / len(f1s)) if len(f1s) == 2 else None
    healthy_tot = sum(matrix[HEALTHY].values())
    healthy_pub = matrix[HEALTHY][EARLY] + matrix[HEALTHY][LATE]
    other_tot = sum(matrix[OTHER].values())
    other_pub = matrix[OTHER][EARLY] + matrix[OTHER][LATE]

    def group_breakdown(key_fn) -> dict:
        buckets = defaultdict(lambda: dict.fromkeys(VISIBLE_OUTPUTS, 0))
        for r, p in zip(rows, predictions, strict=True):
            buckets[key_fn(r)][p["visible"]] += 1
        return {k: dict(v) for k, v in sorted(buckets.items())}

    calibration = compute_calibration(rows, predictions)
    return {
        "matrix": matrix,
        "argmax_matrix": argmax_matrix,
        "per_class": per_class,
        "macro_f1": macro_f1,
        "coverage_supported": ratio(supported_published, supported_total),
        "selective_error_supported": ratio(supported_published - correct_published, supported_published),
        "error_all_publications": ratio(published_total - correct_published, published_total),
        "healthy_published": ratio(healthy_pub, healthy_tot),
        "healthy_no_concluyente": ratio(matrix[HEALTHY]["NO_CONCLUYENTE"], healthy_tot),
        "other_published": ratio(other_pub, other_tot),
        "other_no_concluyente": ratio(matrix[OTHER]["NO_CONCLUYENTE"], other_tot),
        "abstention_total": ratio(len(rows) - published_total, len(rows)),
        "abstention_causes": dict(abstention_causes),
        "calibration": calibration,
        "by_source_and_stratum": group_breakdown(lambda r: f"{r['source']}|{r['stratum_code']}"),
        "by_subclass": group_breakdown(lambda r: f"{r['stratum_code']}|{r['source_label']}"),
        "by_camera": group_breakdown(lambda r: f"{r['stratum_code']}|{r['exif_model']}"),
        "by_exif_day": group_breakdown(lambda r: f"{r['stratum_code']}|{r['exif_day']}"),
    }


def evaluate_reference_checks(report: dict, limits: dict) -> dict:
    ece = report["calibration"]["published_calibration"]["ece"]
    sel_err = report["selective_error_supported"]["rate"]
    return {
        "macro_f1": report["macro_f1"] is not None and report["macro_f1"] >= limits["macro_f1_min"],
        "early_recall": (
            report["per_class"][EARLY]["recall"]["rate"] is not None
            and report["per_class"][EARLY]["recall"]["rate"] >= limits["early_recall_min"]
        ),
        "late_recall": (
            report["per_class"][LATE]["recall"]["rate"] is not None
            and report["per_class"][LATE]["recall"]["rate"] >= limits["late_recall_min"]
        ),
        "coverage_supported": (
            report["coverage_supported"]["rate"] is not None
            and report["coverage_supported"]["rate"] >= limits["coverage_supported_min"]
        ),
        "selective_error_supported": sel_err is not None and sel_err <= limits["selective_error_supported_max"],
        "healthy_false_publication": (
            report["healthy_published"]["rate"] is not None
            and report["healthy_published"]["rate"] <= limits["healthy_false_publication_max"]
        ),
        "other_false_publication": (
            report["other_published"]["rate"] is not None
            and report["other_published"]["rate"] <= limits["other_false_publication_max"]
        ),
        "ece_published": ece is not None and ece <= limits["ece_supported_max"],
    }


def evaluate_once(sealed_dir: Path, bundle_path: Path, expected_seal_sha: str) -> dict:
    seal_path = sealed_dir / "seal.json"
    if not expected_seal_sha or file_hash(seal_path) != expected_seal_sha:
        raise ValueError("Seal SHA-256 mismatch or missing")
    seal = read_json(seal_path)

    if seal.get("purpose") != "ACADEMIC_PILOT_EXTERNAL_ONLY" or seal.get("g2_production_credit") is not False:
        raise ValueError("Invalid seal governance metadata")
    if seal.get("production_authorized") is not False:
        raise ValueError("Seal must keep production_authorized=false")

    manifest_path = sealed_dir / "manifest.json"
    audit_path = sealed_dir / "audit.json"
    if file_hash(manifest_path) != seal["manifest_sha256"]:
        raise ValueError("Manifest SHA-256 mismatch vs seal")
    if file_hash(audit_path) != seal["audit_sha256"]:
        raise ValueError("Audit SHA-256 mismatch vs seal")

    model, bundle, bsha = load_efficientnet_b0_bundle(bundle_path, seal["bundle_sha256"])
    for field in ("architecture", "weights_sha256", "temperature", "threshold", "preprocessing_recipe", "class_map"):
        if seal[field] != bundle[field]:
            raise ValueError(f"Frozen bundle field mismatch vs seal: {field}")

    rows = read_json(manifest_path)
    if dict(Counter(r["stratum_code"] for r in rows)) != seal["counts"]:
        raise ValueError("Manifest stratum counts mismatch vs seal")
    if len({r["sha256"] for r in rows}) != len(rows):
        raise ValueError("Duplicate SHA-256 inside sealed manifest")

    photos_dir = sealed_dir / "photos"
    for r in rows:
        if r.get("split") != "EXTERNAL" or r.get("admission") != "ADMITTED_ACADEMIC_EXTERNAL":
            raise ValueError(f"Invalid row governance fields for {r.get('image_id')}")
        img_path = photos_dir / f"{r['sha256']}.jpg"
        if not img_path.exists() or file_hash(img_path) != r["sha256"]:
            raise ValueError(f"Sealed photo missing or corrupted: {r['sha256']}")

    # Atomic single-attempt lock BEFORE running inference!
    attempt_path = sealed_dir / "attempt.json"
    entry = {
        "panel_id": seal["panel_id"],
        "bundle_id": bundle["bundle_id"],
        "bundle_sha256": bsha,
        "weights_sha256": bundle["weights_sha256"],
        "seal_sha256": expected_seal_sha,
        "g2_production_credit": False,
        "production_authorized": False,
        "started_utc": datetime.now(timezone.utc).isoformat(),
    }
    fd = os.open(str(attempt_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(entry, fh, indent=2)
            fh.write("\n")
    except Exception:
        raise

    predictions = []
    timings_ms = []
    try:
        for r in rows:
            raw = (photos_dir / f"{r['sha256']}.jpg").read_bytes()
            t0 = time.monotonic()
            tensor = field_tensor(raw, "EXTERNAL", bundle["preprocessing_recipe"])
            logits = score(model, tensor.unsqueeze(0))[0]
            timings_ms.append((time.monotonic() - t0) * 1000.0)
            trace = prediction_trace(r, logits, bundle["temperature"], bundle["threshold"])
            trace["source_label"] = r["source_label"]
            trace["exif_model"] = r["exif_model"]
            trace["exif_day"] = r["exif_day"]
            trace["specimen_id"] = r.get("specimen_id")
            predictions.append(trace)
    finally:
        write_json(sealed_dir / "predictions.json", predictions)
        write_json(
            sealed_dir / "progress.json",
            entry | {"completed": len(predictions), "scheduled": len(rows), "complete": len(predictions) == len(rows)},
        )

    report = compute_metrics(rows, predictions)
    checks = evaluate_reference_checks(report, seal["reference_limits"])
    passed_count = sum(1 for v in checks.values() if v is True)
    evaluation = entry | {
        "completed_utc": datetime.now(timezone.utc).isoformat(),
        "total_images": len(rows),
        "measurements": report,
        "reference_limits": seal["reference_limits"],
        "reference_checks": checks,
        "checks_passed": passed_count,
        "checks_total": len(checks),
        "academic_decision": "ACADEMIC_PASS" if passed_count == len(checks) else "ACADEMIC_FAIL",
        "g2_status": "OPEN_PENDING_PRODUCTIVE_G2_REVIEW",
        "predictions_sha256": file_hash(sealed_dir / "predictions.json"),
        "latency_cpu_4t": {
            "median_ms": round(statistics.median(timings_ms), 2),
            "mean_ms": round(statistics.mean(timings_ms), 2),
            "p95_ms": round(statistics.quantiles(timings_ms, n=20, method="inclusive")[18], 2),
            "min_ms": round(min(timings_ms), 2),
            "max_ms": round(max(timings_ms), 2),
        },
        "max_rss_mib": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0, 1),
    }
    write_json(sealed_dir / "evaluation.json", evaluation)
    return evaluation


def summarize_existing_predictions(sealed_dir: Path, expected_seal_sha: str) -> dict:
    """Summarize already-recorded single-attempt predictions without re-running inference."""
    seal_path = sealed_dir / "seal.json"
    if not expected_seal_sha or file_hash(seal_path) != expected_seal_sha:
        raise ValueError("Seal SHA-256 mismatch or missing")
    seal = read_json(seal_path)
    attempt = read_json(sealed_dir / "attempt.json")
    progress = read_json(sealed_dir / "progress.json")
    if attempt.get("seal_sha256") != expected_seal_sha:
        raise ValueError("attempt.json seal_sha256 mismatch")
    if not progress.get("complete") or progress.get("completed") != progress.get("scheduled"):
        raise ValueError("Single-attempt predictions are incomplete")

    manifest_path = sealed_dir / "manifest.json"
    if file_hash(manifest_path) != seal["manifest_sha256"]:
        raise ValueError("Manifest SHA-256 mismatch vs seal")
    rows = read_json(manifest_path)
    preds_path = sealed_dir / "predictions.json"
    predictions = read_json(preds_path)
    if len(rows) != len(predictions):
        raise ValueError("Predictions count mismatch vs manifest")
    for r, p in zip(rows, predictions, strict=True):
        if r["sha256"] != p["sha256"] or r["stratum_code"] != p["truth"]:
            raise ValueError(f"Prediction row mismatch for {r['sha256']}")

    report = compute_metrics(rows, predictions)
    checks = evaluate_reference_checks(report, seal["reference_limits"])
    passed_count = sum(1 for v in checks.values() if v is True)
    started = datetime.fromisoformat(attempt["started_utc"])
    preds_mtime = datetime.fromtimestamp(preds_path.stat().st_mtime, tz=timezone.utc)
    wall_s = round((preds_mtime - started).total_seconds(), 2)

    evaluation = attempt | {
        "completed_utc": preds_mtime.isoformat(),
        "summarized_utc": datetime.now(timezone.utc).isoformat(),
        "note": "Summarized read-only from single-attempt predictions.json after post-inference formatting fix; model was NOT re-run.",
        "total_images": len(rows),
        "measurements": report,
        "reference_limits": seal["reference_limits"],
        "reference_checks": checks,
        "checks_passed": passed_count,
        "checks_total": len(checks),
        "academic_decision": "ACADEMIC_PASS" if passed_count == len(checks) else "ACADEMIC_FAIL",
        "g2_status": "OPEN_PENDING_PRODUCTIVE_G2_REVIEW",
        "predictions_sha256": file_hash(preds_path),
        "end_to_end_wall_clock_s": wall_s,
        "end_to_end_mean_ms_including_decode": round((wall_s * 1000.0) / len(rows), 2),
    }
    write_json(sealed_dir / "evaluation.json", evaluation)
    return evaluation


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("freeze-bundle", "seal", "evaluate", "summarize-predictions"))
    parser.add_argument("--soup-dir", type=Path, default=Path(".local/ml-v1.5.0-experiment/run-10-soup"))
    parser.add_argument("--work-dir", type=Path, default=Path(".local/ml-v1.5.0-experiment/external-v150-mobile"))
    parser.add_argument("--bundle-sha256")
    parser.add_argument("--seal-sha256")
    args = parser.parse_args()

    torch.set_num_threads(4)
    torch.use_deterministic_algorithms(True)

    if args.action == "freeze-bundle":
        res = freeze_bundle(args.soup_dir)
        print(json.dumps(res, indent=2), flush=True)
    elif args.action == "seal":
        res = seal_panel(args.work_dir, args.soup_dir / "bundle.json", args.bundle_sha256)
        print(json.dumps(res, indent=2), flush=True)
    elif args.action in ("evaluate", "summarize-predictions"):
        if args.action == "evaluate":
            res = evaluate_once(args.work_dir / "sealed", args.soup_dir / "bundle.json", args.seal_sha256)
        else:
            res = summarize_existing_predictions(args.work_dir / "sealed", args.seal_sha256)
        summary = {
            "academic_decision": res["academic_decision"],
            "checks_passed": f"{res['checks_passed']}/{res['checks_total']}",
            "reference_checks": res["reference_checks"],
            "macro_f1": res["measurements"]["macro_f1"],
            "matrix": res["measurements"]["matrix"],
            "per_class": res["measurements"]["per_class"],
            "coverage_supported": res["measurements"]["coverage_supported"],
            "selective_error_supported": res["measurements"]["selective_error_supported"],
            "healthy_published": res["measurements"]["healthy_published"],
            "other_published": res["measurements"]["other_published"],
            "calibration": res["measurements"]["calibration"],
            "by_subclass": res["measurements"]["by_subclass"],
            "by_camera": res["measurements"]["by_camera"],
            "by_exif_day": res["measurements"]["by_exif_day"],
            "end_to_end_wall_clock_s": res.get("end_to_end_wall_clock_s"),
            "latency_cpu_4t": res.get("latency_cpu_4t"),
        }
        print(json.dumps(summary, indent=2), flush=True)


if __name__ == "__main__":
    main()
