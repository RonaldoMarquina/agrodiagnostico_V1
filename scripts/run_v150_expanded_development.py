"""Train the v1.5.0 expanded field candidate and compare on the frozen development VAL."""
import argparse
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
import platform
import resource

import PIL
import safetensors
import torch
import torchvision
from safetensors.torch import save_file

from run_v150_field_experiment import (
    DIRECT_RESIZE, FOLDS, INITIAL_WEIGHTS, SEED, SOURCE_ROLES, SPEC,
    TECHNICAL_CLASSES, field_tensor, file_hash, fit_candidate, load_development,
    read_image, read_json, val_report, write_json, write_prediction_receipt,
)

REFERENCE_BUNDLE_HASH = "9ee203156be0734ecc4d57f9e293a8a8924b23700922d31a90dabcc663570af5"
OBSERVED_PANEL_HASH = "3ba135204008db404db1d98cdf85eeb9e5e8d444a2fefa096603530e90569ad1"
REFERENCE_REPORT_HASH = "10103d0f34c9a90f1ce169be0116f8b241a9c9de06b0b9c4a29dfa8be1b9b7fe"
EARLY, LATE, HEALTHY, OTHER = TECHNICAL_CLASSES
FIELD_ADDITIONS = {
    "10.57745/D6DVD5/v4": ("CC-BY-NC", "ACADEMIC_TRAIN_OUTSIDE_OBSERVED_PANEL",
                          {EARLY, LATE, HEALTHY}),
    "10.17632/ptz377bwb8.1": ("CC-BY-4.0", "EXPERIMENTAL_TRAIN_OUTSIDE_OBSERVED_PANEL",
                            {LATE, HEALTHY}),
    "10.17632/bwh3zbpkpv.1": ("CC-BY-4.0", "EXPERIMENTAL_TRAIN_OUTSIDE_OBSERVED_PANEL",
                            {OTHER}),
}


def validate_additions(rows, exclusions, registry):
    known_hashes = {row["sha256"] for row in exclusions}
    known_visuals = {int(row["dhash"], 16) for row in exclusions}
    groups = {row["split_group"] for row in exclusions if "split_group" in row}
    for row in rows:
        source = row["source"]
        if source not in FIELD_ADDITIONS:
            raise ValueError("Fuente fuera de la ampliación autorizada")
        license_code, admission, labels = FIELD_ADDITIONS[source]
        permission = registry.get(source, {})
        if (permission.get("training_admission") != admission
                or permission.get("role") != "DEVELOPMENT_ERROR_ANALYSIS"
                or permission.get("eligible_for_future_external") is not False
                or row["stratum_code"] not in labels or row["license"] != license_code
                or row["usage_scope"] != ("ACADEMIC_LOCAL_NONCOMMERCIAL" if license_code == "CC-BY-NC" else license_code)
                or row["split"] != "TRAIN" or row["split_group"] != f"{source}-TRAIN-FIELD-BLOCK"
                or row["split_group"] in groups or not row["url"] or not row["attribution"]
                or not row["label_review"] or not row["license_evidence_url"]):
            raise ValueError("Procedencia, grupo, etiqueta o uso de TRAIN inválidos")
        digest = row["sha256"]
        visual = int(row["dhash"], 16)
        if digest in known_hashes or any((visual ^ known).bit_count() <= 6 for known in known_visuals):
            raise ValueError("Coincidencia exacta o visual con desarrollo, panel observado u otra adición")
        known_hashes.add(digest)
        known_visuals.add(visual)


def load_comparison(original, expanded, panel_path, bundle):
    snapshot = read_json(expanded / "snapshot.json")
    if (snapshot["status"] != "EXPERIMENTAL_DEVELOPMENT_ONLY"
            or snapshot["deployment_authorized"] is not False
            or set(snapshot["manifest_sha256"]) != set(FOLDS)
            or file_hash(panel_path) != OBSERVED_PANEL_HASH
            or snapshot["observed_excluded_sha256"] != OBSERVED_PANEL_HASH):
        raise ValueError("Expediente de ampliación incompatible")
    partitions, original_snapshot = load_development(original)
    if original_snapshot["manifest_sha256"] != bundle["manifest_sha256"]:
        raise ValueError("Manifiestos históricos alterados")
    for fold in FOLDS:
        digest = file_hash(expanded / f"{fold}.json")
        if (digest != snapshot["manifest_sha256"][fold]
                or (fold != "TRAIN" and digest != bundle["manifest_sha256"][fold])):
            raise ValueError(f"El manifiesto {fold} cambió")
    old_rows, old_tensors, old_labels = partitions["TRAIN"]
    rows = read_json(expanded / "TRAIN.json")
    if rows[:len(old_rows)] != old_rows:
        raise ValueError("La comparación debe conservar TRAIN histórico y añadir solo nuevos archivos")
    additions = rows[len(old_rows):]
    if not additions:
        raise ValueError("Ampliación sin imágenes")
    exclusions = [row for fold in FOLDS for row in partitions[fold][0]]
    exclusions.extend(read_json(panel_path)["rows"])
    validate_additions(additions, exclusions, read_json(SOURCE_ROLES)["sources"])
    new_inputs = torch.stack([
        field_tensor(read_image(expanded / "photos", row["sha256"]), "TRAIN")
        for row in additions
    ])
    new_labels = torch.tensor([TECHNICAL_CLASSES.index(row["stratum_code"]) for row in additions])
    partitions["TRAIN"] = rows, torch.cat((old_tensors, new_inputs)), torch.cat((old_labels, new_labels))
    return partitions, snapshot


def frozen_reference(reference, rows, bundle):
    validation = reference / "validation.json"
    if file_hash(validation) != REFERENCE_REPORT_HASH:
        raise ValueError("Validación histórica alterada")
    info = read_json(validation)["candidates"]["base"]
    receipt = info["selected_predictions"]["VAL_DEC"]
    path = reference / receipt["file"]
    if file_hash(path) != receipt["sha256"]:
        raise ValueError("Recibo histórico alterado")
    saved = read_json(path)
    predictions = saved["predictions"]
    if [(r["sha256"], r["stratum_code"]) for r in rows] != [
            (r["sha256"], r["truth"]) for r in predictions]:
        raise ValueError("Las predicciones de referencia corresponden a otra VAL")
    return val_report(rows, [r["logits"] for r in predictions],
                      bundle["temperature"], bundle["threshold"])


def disposition(reference, candidate):
    keys = ("POTATO_HEALTHY", "OTHER_CROP")
    reject_regression = any(candidate["counts"][code]["accepted"] > reference["counts"][code]["accepted"]
                            for code in keys)
    class_regression = any(candidate["per_class"][code]["tp"] < data["tp"]
                           for code, data in reference["per_class"].items())
    risk = candidate["selective_error"]["rate"]
    reference_risk = reference["selective_error"]["rate"]
    if (not all(candidate["reference_checks"].values()) or reject_regression or class_regression
            or risk is None or risk > reference_risk or candidate["macro_f1"] < reference["macro_f1"]):
        return "REFERENCE_RETAINED"
    return "EXPANDED_CANDIDATE_FOR_CONTROLLED_REVIEW"


def run(original, expanded, panel, reference, checkpoint, output):
    historical_bundle = reference / "bundle.json"
    if file_hash(historical_bundle) != REFERENCE_BUNDLE_HASH or file_hash(checkpoint) != INITIAL_WEIGHTS:
        raise ValueError("Bundle de referencia o checkpoint inicial alterado")
    bundle = read_json(historical_bundle)
    if file_hash(reference / bundle["weights_file"]) != bundle["weights_sha256"]:
        raise ValueError("Pesos históricos alterados")
    dependencies = {"python": platform.python_version(), "torch": torch.__version__,
                    "torchvision": torchvision.__version__, "pillow": PIL.__version__,
                    "safetensors": safetensors.__version__}
    if dependencies != read_json(reference / "validation.json")["dependencies"]:
        raise ValueError("El entorno de comparación difiere del bundle de referencia")
    partitions, snapshot = load_comparison(original, expanded, panel, bundle)
    baseline = frozen_reference(reference, partitions["VAL_DEC"][0], bundle)
    output.mkdir(mode=0o700)
    initial = torch.load(checkpoint, map_location="cpu", weights_only=True)
    selected, state, history, logits = fit_candidate("base", partitions, initial, 6, paired=True)
    weights = output / "base.safetensors"
    save_file(state, str(weights))
    prediction_receipts = {
        fold: write_prediction_receipt(output / f"base-{fold}-predictions.json", partitions[fold][0],
                                       values, selected["temperature"], selected["threshold"])
        for fold, values in logits.items()
    }
    candidate = {
        "status": "CONTROLLED_TEST_ONLY", "production_authorized": False,
        "winner": "base", "architecture": "mobilenet_v3_small",
        "preprocessing": SPEC.to_dict(), "preprocessing_recipe": DIRECT_RESIZE,
        "weights_file": weights.name, "weights_sha256": file_hash(weights),
        "class_map": list(TECHNICAL_CLASSES), "temperature": selected["temperature"],
        "threshold": selected["threshold"], "selection": "VAL_CAL_AND_VAL_DEC_ONLY",
        "manifest_sha256": snapshot["manifest_sha256"],
        "usage_scope": "ACADEMIC_LOCAL_NONCOMMERCIAL",
    }
    bundle_path = output / "bundle.json"
    write_json(bundle_path, candidate)
    write_json(output / "validation.json", {
        "observed_panel_used_only_for_exclusions": True, "seed": SEED,
        "date_utc": datetime.now(timezone.utc).isoformat(),
        "initial_weights_sha256": INITIAL_WEIGHTS, "comparison_split": "VAL_DEC",
        "manifest_sha256": snapshot["manifest_sha256"],
        "bundle_sha256": file_hash(bundle_path), "reference_bundle_sha256": REFERENCE_BUNDLE_HASH,
        "train_counts": dict(Counter(r["stratum_code"] for r in partitions["TRAIN"][0])),
        "reference": baseline, "expanded": selected, "epochs": history,
        "predictions": prediction_receipts, "decision": disposition(baseline, selected),
        "resources": {"threads": torch.get_num_threads(), "machine": platform.machine(),
                      "max_rss_mib": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1)},
        "dependencies": dependencies,
    })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("original", "expanded", "panel", "reference", "checkpoint", "output"):
        parser.add_argument(f"--{name}", type=Path, required=True)
    args = parser.parse_args()
    torch.set_num_threads(4)
    torch.use_deterministic_algorithms(True)
    run(**vars(args))


if __name__ == "__main__":
    main()
