"""Preflight and evaluate the newly reserved Cajamarca field archive once."""

import argparse
from collections import Counter
from dataclasses import asdict
from datetime import datetime, timezone
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import resource
import statistics
import time
from zipfile import ZipFile

from PIL import ExifTags, Image
import torch

from compare_v150_frozen_val import CANDIDATES, OUTPUTS, by_source, verify_val
from run_v150_field_development import FIELD_SEAL, visual_collision
from run_v150_field_experiment import (
    FOLDS, SPEC, TECHNICAL_CLASSES, decode_image_to_rgb, field_tensor, file_hash,
    load_controlled, prediction_trace, read_image, read_json, score, write_json,
)

SOURCE = "10.17632/kh8xjh2zyh.1"
INAT = "iNaturalist:2026-11-28:field-foliage"
INAT_TAXA = {"Zea mays", "Helianthus annuus", "Solanum lycopersicum"}
URL = "https://data.mendeley.com/datasets/kh8xjh2zyh/1"
ARCHIVE_SHA = "bf30aec64dc4d008b4d42c3571e76b259f88b96460efbafd7ab8530a817b5433"
EARLY, LATE, HEALTHY, OTHER = TECHNICAL_CLASSES
LABELS = {"Health": HEALTHY, "Phytophthora": LATE}
CUTOFFS = {"late_recall_min": 0.75, "healthy_false_publication_max": 0.10,
           "other_false_publication_max": 0.05}


def dhash(rgb):
    pixels = rgb.convert("L").resize((9, 8), Image.Resampling.LANCZOS).get_flattened_data()
    value = 0
    for y in range(8):
        for x in range(8):
            i = 9 * y + x
            value = (value << 1) | (pixels[i] > pixels[i + 1])
    return f"{value:016x}"


def controls(root, experiment):
    development = read_json(experiment / "plan.json")
    challenge, seal = verify_val(root / FIELD_SEAL, development["challenge_seal_sha256"])
    rows = list(challenge)
    if SOURCE in seal["source_counts"]:
        raise ValueError("La fuente externa figura en VAL")
    for fold in FOLDS:
        manifest = experiment / f"{fold}.json"
        if file_hash(manifest) != development["manifest_sha256"][fold]:
            raise ValueError("Control de desarrollo alterado")
        rows.extend(read_json(manifest))
    if any(row["source"] == SOURCE or row["source"].lower().startswith("inaturalist") for row in rows):
        raise ValueError("La fuente externa figura en desarrollo")
    historical = {}
    for relative, digest in seal["controls"].items():
        if relative.endswith(".jsonl"):
            file = root.parent / relative
            if file_hash(file) != digest:
                raise ValueError("Control histórico alterado")
            historical[relative] = digest
            for line in file.read_text().splitlines():
                row = json.loads(line)
                visual = row.get("dhash") or row.get("dhash64")
                if row.get("sha256"):
                    rows.append({"sha256": row["sha256"], "dhash": visual})
    return rows, development["manifest_sha256"], historical


def inspect(payload, name):
    directory = name.split("/")[1]
    digest = sha256(payload).hexdigest()
    row = {"image_id": f"{SOURCE}:{name}", "source": SOURCE, "source_path": name,
           "sha256": digest, "license": "CC-BY-4.0", "license_evidence_url": URL,
           "url": URL, "attribution": "Joselyn Sanchez-Sanchez; Cesar Minguillo-Rubio; Juan Arcila-Diaz",
           "stratum_code": LABELS[directory], "source_label": directory,
           "split": "EXTERNAL", "split_group": "CAJAMARCA-SAPALI-SOURCE-CAMPAIGN",
           "group_basis": "SOURCE_CAMPAIGN_ONLY_PLANT_AND_PLOT_UNKNOWN",
           "label_review": "PUBLISHER_FOLDERS_AND_INTERNAL_VISUAL_SAMPLE; NO_ETIOLOGICAL_CONFIRMATION"}
    try:
        with Image.open(BytesIO(payload)) as raw:
            exif = raw.getexif()
            clock = exif.get_ifd(ExifTags.IFD.Exif).get(36867) or exif.get(306)
            row.update(size=list(raw.size), exif_day=clock[:10] if isinstance(clock, str) else None)
        rgb, preflight = decode_image_to_rgb(payload, SPEC)
    except (OSError, ValueError) as exc:
        return row | {"admission": "EXCLUDED", "reason": "DECODE_OR_DIMENSION_LIMIT", "error": str(exc)}
    row |= {"dhash": dhash(rgb), "preflight": asdict(preflight)}
    if rgb.size == (224, 224) or not row["exif_day"]:
        return row | {"admission": "EXCLUDED", "reason": "RESIZED_OR_NO_CAPTURE_METADATA"}
    return row


def supplemental_rows(custody):
    reviewed = read_json(custody / "inat-reviewed.json")
    for item in read_json(custody / "inat-files.json"):
        photo_id = item["id"]
        row = {"image_id": f"inaturalist:photo:{photo_id}", "source": INAT,
               "source_path": f"observations/{item['observation']}/photos/{photo_id}",
               "stratum_code": OTHER, "source_label": item["label"], "license": item["license"],
               "attribution": item["attribution"], "url": item["url"], "split": "EXTERNAL",
               "license_evidence_url": item["license_evidence_url"], "split_group": item["group"],
               "group_basis": "OBSERVER_DAY_BLOCK_NO_PLANT_ID",
               "label_review": "RESEARCH_GRADE_TAXON_AND_INTERNAL_FOLIAGE_SCREEN"}
        if (not isinstance(photo_id, int) or photo_id <= 0
                or item["url"] != f"https://inaturalist-open-data.s3.amazonaws.com/photos/{photo_id}/original.jpg"
                or item["license_evidence_url"] != f"https://www.inaturalist.org/photos/{photo_id}"
                or item["license"] != "CC-BY" or item["label"] not in INAT_TAXA
                or not item["attribution"] or not item["group"]):
            raise ValueError("Procedencia iNaturalist inválida")
        if item["download"] != "OK":
            yield row | {"admission": "EXCLUDED", "reason": "SOURCE_FILE_UNAVAILABLE"}, None
            continue
        payload = (custody / "inat-originals" / f"{photo_id}.jpg").read_bytes()
        row["sha256"] = sha256(payload).hexdigest()
        try:
            rgb, preflight = decode_image_to_rgb(payload, SPEC)
        except ValueError as exc:
            yield row | {"admission": "EXCLUDED", "reason": "DECODE_OR_DIMENSION_LIMIT",
                         "error": str(exc)}, None
            continue
        row |= {"dhash": dhash(rgb), "preflight": asdict(preflight)}
        if reviewed.get(str(photo_id)) != "FOLIAGE_CLEAR_FROM_ORIGINAL_OBSERVATION":
            yield row | {"admission": "EXCLUDED", "reason": "FOLIAGE_SCREEN_EXCLUDED"}, None
        else:
            yield row, payload


def checked_bundle(root, experiment, comparison_sha256):
    path = experiment / "comparison.json"
    if file_hash(path) != comparison_sha256:
        raise ValueError("Acta de selección alterada")
    comparison = read_json(path)
    label = comparison["selected_exploratory"]
    selected = experiment if label == "run-04" else root / label
    if label not in {*CANDIDATES, "run-04"} or comparison["selection_scope"] != "VAL_DEC_ONLY":
        raise ValueError("Selección incompatible")
    bundle_sha = comparison["reports"][label]["bundle_sha256"]
    return selected / "bundle.json", bundle_sha


def preflight(root, experiment, comparison_sha, output, supplement):
    archive = root / "external-reserve-cajamarca/dataset.zip"
    if file_hash(archive) != ARCHIVE_SHA:
        raise ValueError("ZIP distinto al publicado")
    bundle_path, bundle_sha = checked_bundle(root, experiment, comparison_sha)
    _, bundle = load_controlled(bundle_path, bundle_sha)
    known, development_hashes, historical = controls(root, experiment)
    exact = {row["sha256"] for row in known}
    known_visuals = [row for row in known if row.get("dhash")]
    output.mkdir(mode=0o700)
    photos = output / "photos"
    photos.mkdir(mode=0o700)
    audit, admitted = [], []

    def register(row, payload):
        if "admission" not in row:
            collision = (("DUPLICATE_SHA256", row["sha256"]) if row["sha256"] in exact
                         else visual_collision(row, known_visuals))
            if collision:
                row |= {"admission": "EXCLUDED", "reason": collision[0], "collision_sha256": collision[1]}
            else:
                row |= {"admission": "ADMITTED_EXPLORATORY", "reason": "LICENSED_CAPTURE_WITHOUT_DETECTED_OVERLAP"}
                (photos / f"{row['sha256']}.jpg").write_bytes(payload)
                exact.add(row["sha256"])
                known_visuals.append(row)
                admitted.append(row)
        audit.append(row)

    with ZipFile(archive) as source:
        for member in sorted(source.infolist(), key=lambda item: item.filename):
            if member.is_dir():
                continue
            payload = source.read(member)
            register(inspect(payload, member.filename), payload)
    if len(audit) != 484:
        raise ValueError("Archivo con inventario inesperado")
    supplement_hashes = {}
    if supplement:
        supplement_hashes = {name: file_hash(supplement / name) for name in
                             ("inat-files.json", "inat-reviewed.json")}
        for row, payload in supplemental_rows(supplement):
            register(row, payload)
    counts = Counter(row["stratum_code"] for row in admitted)
    if set(counts) != ({LATE, HEALTHY, OTHER} if supplement else {LATE, HEALTHY}):
        raise ValueError("Estratos admitidos insuficientes")
    write_json(output / "audit.json", audit)
    write_json(output / "manifest.json", admitted)
    write_json(output / "seal.json", {
        "purpose": "EXPLORATORY_EXTERNAL_ONLY", "g2_credit": False, "source": SOURCE,
        "archive_sha256": ARCHIVE_SHA, "comparison_sha256": comparison_sha, "bundle_sha256": bundle_sha,
        "weights_sha256": bundle["weights_sha256"], "temperature": bundle["temperature"],
        "threshold": bundle["threshold"], "preprocessing": bundle["preprocessing"],
        "preprocessing_recipe": bundle["preprocessing_recipe"], "class_map": bundle["class_map"],
        "manifest_sha256": file_hash(output / "manifest.json"), "audit_sha256": file_hash(output / "audit.json"),
        "control_manifest_sha256": development_hashes, "historical_control_sha256": historical,
        "counts": dict(counts), "unmeasured": [label for label in TECHNICAL_CLASSES if label not in counts],
        "reference_limits": CUTOFFS, "supplement_receipts_sha256": supplement_hashes,
        "grouping": "Una campaña en Sapalí y bloques observador-día de iNaturalist cuando aplique; "
                    "sin IDs de planta o parcela.",
        "sealed_utc": datetime.now(timezone.utc).isoformat(),
    })
    print(json.dumps({"counts": counts, "seal_sha256": file_hash(output / "seal.json"),
                      "excluded": dict(Counter(row["reason"] for row in audit if row["admission"] == "EXCLUDED"))}))


def ratio(numerator, denominator):
    return {"numerator": numerator, "denominator": denominator,
            "rate": numerator / denominator if denominator else None}


def metrics(rows, predictions):
    matrix = {label: dict.fromkeys(OUTPUTS, 0) for label in TECHNICAL_CLASSES}
    for row, predict in zip(rows, predictions, strict=True):
        matrix[row["stratum_code"]][predict["visible"]] += 1
    published = sum(matrix[label][output] for label in matrix for output in OUTPUTS[:2])
    correct = matrix[EARLY][EARLY] + matrix[LATE][LATE]
    positives = sum(sum(matrix[label].values()) for label in OUTPUTS[:2])
    accepted_positives = sum(matrix[label][output] for label in OUTPUTS[:2] for output in OUTPUTS[:2])
    per_class = {}
    for label in OUTPUTS[:2]:
        support = sum(matrix[label].values())
        tp = matrix[label][label]
        fp, fn = sum(matrix[truth][label] for truth in matrix if truth != label), support - tp
        per_class[label] = {"tp": tp, "fp": fp, "fn": fn, "recall": ratio(tp, support),
                            "f1": ratio(2 * tp, 2 * tp + fp + fn) if support else ratio(0, 0)}
    return {"matrix": matrix, "per_class": per_class, "macro_f1": None,
            "sana_publicada": ratio(sum(matrix[HEALTHY][label] for label in OUTPUTS[:2]),
                                    sum(matrix[HEALTHY].values())),
            "other_publicado": ratio(sum(matrix[OTHER][label] for label in OUTPUTS[:2]),
                                     sum(matrix[OTHER].values())),
            "abstention": ratio(len(rows) - published, len(rows)),
            "coverage_supported": ratio(accepted_positives, positives),
            "selective_error_supported": ratio(accepted_positives - correct, accepted_positives),
            "error_all_publications": ratio(published - correct, published),
            "source_matrices": by_source(rows, predictions),
            "crop_matrices": by_source(
                [row | {"source": row["source_label"] if row["source"] == INAT else SOURCE} for row in rows],
                predictions)}


def evaluate_once(root, experiment, comparison_sha, output, seal_sha):
    seal_path = output / "seal.json"
    if not seal_sha or file_hash(seal_path) != seal_sha:
        raise ValueError("Sello EXTERNAL alterado")
    seal = read_json(seal_path)
    manifest = output / "manifest.json"
    bundle_path, bundle_sha = checked_bundle(root, experiment, comparison_sha)
    if (seal["purpose"] != "EXPLORATORY_EXTERNAL_ONLY" or seal["g2_credit"] is not False
            or seal["source"] != SOURCE or seal["bundle_sha256"] != bundle_sha
            or seal["comparison_sha256"] != comparison_sha or seal["manifest_sha256"] != file_hash(manifest)
            or seal["audit_sha256"] != file_hash(output / "audit.json")):
        raise ValueError("Acta externa incompatible")
    model, bundle = load_controlled(bundle_path, bundle_sha)
    rows = read_json(manifest)
    expected_licenses = {SOURCE: "CC-BY-4.0", INAT: "CC-BY"}
    if (len({row["sha256"] for row in rows}) != len(rows)
            or dict(Counter(row["stratum_code"] for row in rows)) != seal["counts"]
            or any(row["license"] != expected_licenses.get(row["source"])
                   or row["split"] != "EXTERNAL" or row["admission"] != "ADMITTED_EXPLORATORY"
                   or not row["url"] or not row["attribution"] or not row["preflight"]
                   or not row["license_evidence_url"] or not row["split_group"] for row in rows)):
        raise ValueError("Expediente externo inválido")
    frozen_fields = ("weights_sha256", "temperature", "threshold", "preprocessing",
                     "preprocessing_recipe", "class_map")
    if any(seal[field] != bundle[field] for field in frozen_fields):
        raise ValueError("Configuración externa distinta del bundle congelado")
    for row in rows:
        read_image(output / "photos", row["sha256"])
    entry = {"bundle_sha256": bundle_sha, "seal_sha256": seal_sha, "g2_credit": False,
             "started_utc": datetime.now(timezone.utc).isoformat()}
    # One marker per archive in its original custody directory, even if a seal is rebuilt.
    marker = root / "external-reserve-cajamarca" / "evaluation-start.json"
    predictions, timings = [], []
    with marker.open("x") as stream:
        json.dump(entry, stream, indent=2)
    try:
        for row in rows:
            payload = read_image(output / "photos", row["sha256"])
            start = time.monotonic()
            data = field_tensor(payload, "EXTERNAL", bundle["preprocessing_recipe"])
            logits = score(model, data.unsqueeze(0))[0]
            timings.append((time.monotonic() - start) * 1000)
            predictions.append(prediction_trace(row, logits, bundle["temperature"], bundle["threshold"]))
    finally:
        write_json(output / "predictions.json", predictions)
        write_json(output / "progress.json", entry | {"completed": len(predictions), "scheduled": len(rows),
                                                       "complete": len(predictions) == len(rows)})
    report = metrics(rows, predictions)
    write_json(output / "evaluation.json", entry | {
        "measurements": report, "reference_checks": {
            "late": report["per_class"][LATE]["recall"]["rate"] >= seal["reference_limits"]["late_recall_min"],
            "healthy": report["sana_publicada"]["rate"] <= seal["reference_limits"]["healthy_false_publication_max"],
            "other": (report["other_publicado"]["rate"] <= seal["reference_limits"]["other_false_publication_max"]
                      if report["other_publicado"]["rate"] is not None else None),
        }, "g2": "OPEN_INSUFFICIENT_EVIDENCE", "completed_utc": datetime.now(timezone.utc).isoformat(),
        "predictions_sha256": file_hash(output / "predictions.json"),
        "median_ms": statistics.median(timings),
        "p95_ms": statistics.quantiles(timings, n=20, method="inclusive")[18],
        "max_rss_mib": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1),
    })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("preflight", "evaluate"))
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--experiment", type=Path, required=True)
    parser.add_argument("--comparison-sha256", required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seal-sha256")
    parser.add_argument("--inat-custody", type=Path)
    args = parser.parse_args()
    torch.set_num_threads(4)
    torch.use_deterministic_algorithms(True)
    common = args.root, args.experiment, args.comparison_sha256, args.output
    if args.action == "preflight":
        preflight(*common, args.inat_custody)
    else:
        evaluate_once(*common, args.seal_sha256)


if __name__ == "__main__":
    main()
