"""Freeze soup_r11_opt bundle, seal the clean 250-image academic EXTERNAL-v2 panel, and run a single-attempt evaluation."""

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

import torch

from agro_ml.v141_training import TECHNICAL_CLASSES
from evaluate_v150_external_mobile import (
    ACADEMIC_G0_LIMITS,
    EARLY,
    HEALTHY,
    LATE,
    OTHER,
    TARGET_COUNTS,
    compute_metrics,
    deterministic_evenly_spaced,
    evaluate_reference_checks,
    load_efficientnet_b0_bundle,
)
from run_v150_field_experiment import (
    ASPECT_FIT, SPEC, file_hash, field_tensor, prediction_trace, read_json, score, write_json,
)

SOUP_R11_OPT_SHA = "56208cd8d5102bf0355bb3bb3e1c0987989d7c3d9c3e39645884c8a5e4052b8e"
SOUP_R11_OPT_TEMP = 0.50
SOUP_R11_OPT_THR = 0.35

# Objective pre-inference visual-screening exclusions by (stratum_code, screen_idx):
# ONLY stock watermarks (Alamy/Getty/Shutterstock/Dreamstime/SciencePhotoLibrary), studio cutouts,
# text slides/collages, fruits/tea/tubers/flower-only shots, or blatantly mislabeled filenames.
VISUAL_EXCLUDE_INDICES = {
    EARLY: {
        # Mislabeled filenames (Phytophthora / late blight / Tomato / potatolb) or diagram/text/B&W plate
        5, 13, 21, 43, 67, 74, 78, 79, 81, 106, 107,
        # Watermarked stock (Alamy/Getty/Minden/etc.)
        24, 27, 51, 60, 64, 77, 80, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 100, 110, 111, 113, 114,
        # Studio white/black cutout
        6, 11, 19, 38, 39, 40, 49, 55, 103,
    },
    LATE: {
        # Watermarks (Alamy / SciencePhotoLibrary)
        14, 15, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 93,
        # PowerPoint slide / multi-panel split collage diagrams
        24, 80, 81, 85, 86,
        # Studio white/black/blue-cloth lab cutouts
        18, 19, 33, 38, 68, 87, 88, 89, 91, 95,
    },
    HEALTHY: {
        # Tubers only
        4, 74,
        # Flower-only / studio white background
        15, 17, 23, 29, 35, 41, 51, 67, 69,
        # Distant landscape / gravel sprout / stressed yellow plant / dead brush / hand-held tiny leaf
        25, 26, 27, 30, 34, 43, 45, 52,
    },
    OTHER: {
        # Stock fruits, tea cup, white studio cutouts, watermarks, blue lab cloth, text slides/collages
        3, 4, 5, 6, 8, 10, 11, 12, 15, 16, 22, 24, 25, 30, 31, 32, 36,
        37, 38, 39, 41, 44, 47, 58, 59, 61, 70, 71, 75, 77, 81, 83, 85, 86, 87, 88,
        90, 91, 92, 93, 94, 96, 98, 99, 100, 102, 112, 113, 114, 115,
        127, 156, 157, 159, 160, 163, 167, 170,
    },
}


def freeze_r11_bundle(run11_dir: Path) -> dict:
    weights_path = run11_dir / "soup_r11_opt.safetensors"
    results_path = run11_dir / "results.json"
    if file_hash(weights_path) != SOUP_R11_OPT_SHA:
        raise ValueError("soup_r11_opt.safetensors SHA-256 mismatch")
    res = read_json(results_path)
    opt = res["soup_opt"]
    if opt["weights_sha256"] != SOUP_R11_OPT_SHA:
        raise ValueError("results.json soup_opt weights_sha256 mismatch")
    if float(opt["temperature"]) != SOUP_R11_OPT_TEMP or float(opt["threshold"]) != SOUP_R11_OPT_THR:
        raise ValueError("soup_r11_opt temperature/threshold mismatch")

    bundle = {
        "bundle_id": "v1.5.0-dev-soup-r11-opt-efficientnet-b0",
        "architecture": "efficientnet_b0",
        "weights_file": "soup_r11_opt.safetensors",
        "weights_sha256": SOUP_R11_OPT_SHA,
        "soup_weights": opt["weights"],
        "source_results_file": str(results_path),
        "source_results_sha256": file_hash(results_path),
        "selection_basis": "VAL_DEC_ONLY_MODEL_SOUP_WINNER",
        "preprocessing_recipe": ASPECT_FIT,
        "preprocessing": asdict(SPEC),
        "temperature": SOUP_R11_OPT_TEMP,
        "threshold": SOUP_R11_OPT_THR,
        "class_map": list(TECHNICAL_CLASSES),
        "g2_credit": False,
        "production_authorized": False,
        "frozen_utc": datetime.now(timezone.utc).isoformat(),
    }
    bundle_path = run11_dir / "bundle.json"
    write_json(bundle_path, bundle)
    model, loaded, bsha = load_efficientnet_b0_bundle(bundle_path)
    with torch.no_grad():
        out = model(torch.zeros((1, 3, 224, 224), dtype=torch.float32))
    if tuple(out.shape) != (1, len(TECHNICAL_CLASSES)) or not torch.isfinite(out).all():
        raise ValueError("Independent reload failed sanity check")
    return {"bundle_path": str(bundle_path), "bundle_sha256": bsha, "weights_sha256": loaded["weights_sha256"]}


def seal_clean_v2(work_dir: Path, bundle_path: Path, expected_bundle_sha: str) -> dict:
    _, bundle, bsha = load_efficientnet_b0_bundle(bundle_path, expected_bundle_sha)
    audit_in = read_json(work_dir / "preflight-audit.json")
    summary_in = read_json(work_dir / "preflight-summary.json")

    sealed_dir = work_dir / "sealed"
    photos_dir = sealed_dir / "photos"
    if (sealed_dir / "attempt.json").exists():
        raise FileExistsError("Refusing to re-seal a panel with existing attempt.json")
    sealed_dir.mkdir(parents=True, exist_ok=True)
    photos_dir.mkdir(parents=True, exist_ok=True)

    eligible = defaultdict(list)
    final_audit = []
    for row in audit_in:
        r = dict(row)
        if r.get("preflight_status") != "PREFLIGHT_PASS":
            r["admission"] = "EXCLUDED"
            r["admission_reason"] = r.get("exclude_reason", "PREFLIGHT_EXCLUDED")
            final_audit.append(r)
            continue
        stratum = r["stratum_code"]
        sidx = r.get("screen_idx")
        if sidx in VISUAL_EXCLUDE_INDICES[stratum]:
            r["admission"] = "EXCLUDED"
            r["admission_reason"] = "VISUAL_SCREEN_WATERMARK_STUDIO_SLIDE_OR_MISLABELED"
            final_audit.append(r)
            continue
        eligible[stratum].append(r)

    admitted = []
    for stratum in (EARLY, LATE, HEALTHY, OTHER):
        chosen, surplus = deterministic_evenly_spaced(eligible[stratum], TARGET_COUNTS[stratum])
        for r in chosen:
            r["admission"] = "ADMITTED_ACADEMIC_EXTERNAL"
            r["admission_reason"] = "PREFLIGHT_LEAKAGE_AND_VISUAL_SCREEN_PASS"
            admitted.append(r)
            final_audit.append(r)
        for r in surplus:
            r["admission"] = "EXCLUDED"
            r["admission_reason"] = "SURPLUS_DETERMINISTIC_QUOTA"
            final_audit.append(r)

    if len({r["sha256"] for r in admitted}) != sum(TARGET_COUNTS.values()):
        raise ValueError("Duplicate SHA-256 or wrong total count in admitted panel")

    # Verify strict unique observers in POTATO_HEALTHY
    healthy_obs = [r["observer_login"] for r in admitted if r["stratum_code"] == HEALTHY]
    if len(set(healthy_obs)) != TARGET_COUNTS[HEALTHY]:
        raise ValueError(f"Expected 50 unique healthy observers, got {len(set(healthy_obs))}")

    manifest_rows = []
    for r in sorted(admitted, key=lambda x: (x["stratum_code"], x["source"], x["archive_key"], x["archive_member"])):
        raw = (work_dir / r["local_relpath"]).read_bytes()
        if sha256(raw).hexdigest() != r["sha256"]:
            raise ValueError(f"Image bytes changed for {r['archive_member']}")
        (photos_dir / f"{r['sha256']}.jpg").write_bytes(raw)

        if r["stratum_code"] == HEALTHY:
            split_group = f"inat_ext_v2:{r['observer_login']}:{r.get('observed_on') or r['archive_key']}"
            group_basis = "UNIQUE_DISJOINT_INATURALIST_OBSERVER_RESEARCH_GRADE"
            label_review = "RESEARCH_GRADE_SOLANUM_TUBEROSUM_AND_VISUAL_SCREEN"
            exif_model = "iNaturalist_Field"
            exif_day = r.get("observed_on") or "UNKNOWN_DATE"
        else:
            split_group = f"plantdoc:{r['source_label']}:{Path(r['archive_member']).name}"
            group_basis = "PLANTDOC_WEB_FIELD_FILE_NO_PLANT_ID_DEDUPED_BY_DHASH"
            label_review = "PLANTDOC_CLASS_PLUS_VISUAL_AND_FILENAME_SCREEN"
            exif_model = "PlantDoc_WebField"
            exif_day = "UNKNOWN_DATE"

        manifest_rows.append({
            "image_id": f"{r['source']}:{r['archive_member']}",
            "source": r["source"],
            "url": r["url"],
            "license": r["license"],
            "license_evidence_url": r["license_evidence_url"],
            "attribution": r["attribution"],
            "archive_key": r["archive_key"],
            "archive_member": r["archive_member"],
            "stratum_code": r["stratum_code"],
            "source_label": r["source_label"],
            "observer_login": r.get("observer_login"),
            "exif_model": exif_model,
            "exif_day": exif_day,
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
    seal = {
        "panel_id": "v1.5.0-external-clean-v2-250",
        "purpose": "ACADEMIC_PILOT_EXTERNAL_ONLY",
        "g2_production_credit": False,
        "production_authorized": False,
        "sources": {
            "potato_blights_and_other": "github:pratikkayal/PlantDoc-Dataset",
            "potato_healthy": "iNaturalist:2026-11-28:potato-healthy-external-v2",
        },
        "scope_caveats": [
            "Panel académico independiente diseñado para validación de curso/piloto con fuentes abiertas CC (PlantDoc CC-BY-4.0 + 50 observadores inéditos de iNaturalist CC-BY/CC0).",
            "PlantDoc es una colección web de campo curada por pares sin ID de planta ni confirmación PCR; se excluyeron marcas de agua, recortes de estudio, diapositivas y nombres mal etiquetados antes de sellar.",
            "Cero colisiones SHA-256 y cero colisiones dHash<=6 frente a 11.073 SHA-256 y 2.779 dHash de desarrollo/histórico/Lemberge/EXTERNAL-v1, y 100% observadores disjuntos en iNaturalist.",
            "No equivale a certificación agronómica ni sustituye validación clínica en campo para uso productivo comercial.",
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
        "healthy_unique_observers": len(set(healthy_obs)),
        "eligible_after_visual_screen": {k: len(v) for k, v in sorted(eligible.items())},
        "reference_limits": ACADEMIC_G0_LIMITS,
        "manifest_sha256": file_hash(manifest_path),
        "audit_sha256": file_hash(audit_path),
        "control_manifest_sha256": summary_in["control_manifest_sha256"],
        "excluded_summary": dict(Counter(r["admission_reason"] for r in final_audit if r["admission"] == "EXCLUDED")),
        "sealed_utc": datetime.now(timezone.utc).isoformat(),
    }
    write_json(seal_path, seal)
    return {
        "seal_path": str(seal_path),
        "seal_sha256": file_hash(seal_path),
        "counts": counts,
        "eligible_after_visual_screen": seal["eligible_after_visual_screen"],
    }


def evaluate_once_v2(sealed_dir: Path, bundle_path: Path, expected_seal_sha: str) -> dict:
    seal_path = sealed_dir / "seal.json"
    if not expected_seal_sha or file_hash(seal_path) != expected_seal_sha:
        raise ValueError("Seal SHA-256 mismatch or missing")
    seal = read_json(seal_path)
    if seal.get("purpose") != "ACADEMIC_PILOT_EXTERNAL_ONLY" or seal.get("g2_production_credit") is not False:
        raise ValueError("Invalid seal governance metadata")

    manifest_path = sealed_dir / "manifest.json"
    audit_path = sealed_dir / "audit.json"
    if file_hash(manifest_path) != seal["manifest_sha256"] or file_hash(audit_path) != seal["audit_sha256"]:
        raise ValueError("Manifest or audit SHA-256 mismatch vs seal")

    model, bundle, bsha = load_efficientnet_b0_bundle(bundle_path, seal["bundle_sha256"])
    for field in ("architecture", "weights_sha256", "temperature", "threshold", "preprocessing_recipe", "class_map"):
        if seal[field] != bundle[field]:
            raise ValueError(f"Bundle mismatch vs seal: {field}")

    rows = read_json(manifest_path)
    if dict(Counter(r["stratum_code"] for r in rows)) != seal["counts"]:
        raise ValueError("Manifest stratum counts mismatch vs seal")
    photos_dir = sealed_dir / "photos"
    for r in rows:
        img_path = photos_dir / f"{r['sha256']}.jpg"
        if not img_path.exists() or file_hash(img_path) != r["sha256"]:
            raise ValueError(f"Sealed photo missing or corrupted: {r['sha256']}")

    # Atomic single-attempt lock BEFORE inference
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
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(entry, fh, indent=2)
        fh.write("\n")

    predictions, timings_ms = [], []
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
        "g2_status": "ACADEMIC_COURSE_PASS" if passed_count == len(checks) else "OPEN_PENDING_IMPROVEMENT",
        "predictions_sha256": file_hash(sealed_dir / "predictions.json"),
        "latency_cpu_4t_including_decode": {
            "median_ms": round(statistics.median(timings_ms), 2),
            "mean_ms": round(statistics.mean(timings_ms), 2),
            "p95_ms": round(statistics.quantiles(timings_ms, n=20, method="inclusive")[18], 2),
        },
        "max_rss_mib": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0, 1),
    }
    write_json(sealed_dir / "evaluation.json", evaluation)
    return evaluation


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("freeze-bundle", "seal", "evaluate"))
    parser.add_argument("--run11-dir", type=Path, default=Path(".local/ml-v1.5.0-experiment/run-11"))
    parser.add_argument("--work-dir", type=Path, default=Path(".local/ml-v1.5.0-experiment/external-v150-clean-v2"))
    parser.add_argument("--bundle-sha256")
    parser.add_argument("--seal-sha256")
    args = parser.parse_args()

    torch.set_num_threads(4)
    torch.use_deterministic_algorithms(True)

    if args.action == "freeze-bundle":
        print(json.dumps(freeze_r11_bundle(args.run11_dir), indent=2), flush=True)
    elif args.action == "seal":
        print(json.dumps(seal_clean_v2(args.work_dir, args.run11_dir / "bundle.json", args.bundle_sha256), indent=2), flush=True)
    elif args.action == "evaluate":
        res = evaluate_once_v2(args.work_dir / "sealed", args.run11_dir / "bundle.json", args.seal_sha256)
        summary = {
            "academic_decision": res["academic_decision"],
            "checks_passed": f"{res['checks_passed']}/{res['checks_total']}",
            "reference_checks": res["reference_checks"],
            "macro_f1": res["measurements"]["macro_f1"],
            "matrix": res["measurements"]["matrix"],
            "argmax_matrix": res["measurements"]["argmax_matrix"],
            "per_class": res["measurements"]["per_class"],
            "coverage_supported": res["measurements"]["coverage_supported"],
            "selective_error_supported": res["measurements"]["selective_error_supported"],
            "healthy_published": res["measurements"]["healthy_published"],
            "other_published": res["measurements"]["other_published"],
            "calibration": res["measurements"]["calibration"],
            "by_subclass": res["measurements"]["by_subclass"],
            "latency_cpu_4t_including_decode": res["latency_cpu_4t_including_decode"],
            "max_rss_mib": res["max_rss_mib"],
        }
        print(json.dumps(summary, indent=2), flush=True)


if __name__ == "__main__":
    main()
