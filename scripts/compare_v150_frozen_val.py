"""Compare the historical v1.5 candidates on a sealed, development-only field VAL."""

import argparse
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import torch

from run_v150_field_experiment import (
    PUBLISHABLE_CLASSES, SOURCE_ROLES, TECHNICAL_CLASSES, field_tensor, file_hash, load_controlled,
    prediction_trace, read_image, read_json, score, val_report, write_json,
)

CANDIDATES = {
    "run-02": ("9ee203156be0734ecc4d57f9e293a8a8924b23700922d31a90dabcc663570af5", 0.50, 0.50),
    "run-03": ("fddcbd09a73c7ee76f9ae582cad11f8e9930a83b3da841f0aac670ae77acaa1e", 0.50, 0.75),
}
OUTPUTS = (*PUBLISHABLE_CLASSES, "NO_CONCLUYENTE")


def verify_val(dataset, seal_hash):
    seal_path = dataset / "seal.json"
    if file_hash(seal_path) != seal_hash:
        raise ValueError("Sello VAL alterado")
    seal = read_json(seal_path)
    manifest = dataset / "VAL.json"
    if (seal["scope"] != "DEVELOPMENT_COMPARISON_ONLY" or seal["tuning_authorized"] is not False
            or seal["g2_credit"] is not False or file_hash(manifest) != seal["val_sha256"]
            or file_hash(dataset / "decisions.json") != seal["decision_sha256"]):
        raise ValueError("Expediente de la VAL comparativa inválido")
    rows = read_json(manifest)
    roles = read_json(SOURCE_ROLES)["sources"]
    if (set(row["stratum_code"] for row in rows) != set(TECHNICAL_CLASSES)
            or len({row["sha256"] for row in rows}) != len(rows)
            or Counter(row["source"] for row in rows) != seal["source_counts"]
            or any(row["split"] != "VAL_FIELD_COMPARISON" or not row["split_group"]
                   or not row["url"] or not row["attribution"] or not row["license"]
                   or roles.get(row["source"], {}).get("role") != "DEVELOPMENT_COMPARISON_VAL"
                   for row in rows)):
        raise ValueError("Fuente reservada, estrato ausente o fila de VAL inválida")
    return rows, seal


def by_source(rows, receipts):
    counts = Counter((row["source"], row["stratum_code"], prediction["visible"])
                     for row, prediction in zip(rows, receipts))
    return {
        source: {
            label: {visible: counts[source, label, visible] for visible in OUTPUTS}
            for label in TECHNICAL_CLASSES
            if any(counts[source, label, visible] for visible in OUTPUTS)
        }
        for source in dict.fromkeys(row["source"] for row in rows)
    }


def compare(dataset, seal_hash, experiment, result):
    rows, seal = verify_val(dataset, seal_hash)
    sets = {}
    for run, (digest, temperature, threshold) in CANDIDATES.items():
        file = experiment / run / "bundle.json"
        if file_hash(file) != digest:
            raise ValueError(f"Bundle alterado {run}")
        bundle = read_json(file)
        if (bundle["temperature"] != temperature or bundle["threshold"] != threshold
                or bundle["production_authorized"] is not False):
            raise ValueError(f"Política congelada incompatible {run}")
        recipe = bundle["preprocessing_recipe"]
        if recipe not in sets:
            sets[recipe] = torch.stack([
                field_tensor(read_image(dataset / "photos", row["sha256"]), "VAL", recipe) for row in rows
            ])

    result.mkdir(mode=0o700)
    attempt = {
        "started_utc": datetime.now(timezone.utc).isoformat(), "seal_sha256": seal_hash,
        "val_sha256": seal["val_sha256"], "g2_credit": False, "planned_rows": len(rows),
        "tuning_performed": False,
    }
    write_json(result / "attempt.json", attempt)
    reports = {}
    for run, (digest, temperature, threshold) in CANDIDATES.items():
        model, bundle = load_controlled(experiment / run / "bundle.json", digest)
        logits = score(model, sets[bundle["preprocessing_recipe"]])
        receipts = [prediction_trace(row, values, temperature, threshold) for row, values in zip(rows, logits)]
        receipt_file = result / f"{run}-predictions.json"
        write_json(receipt_file, receipts)
        metrics = val_report(rows, logits, temperature, threshold)
        metrics["split"] = "VAL_FIELD_COMPARISON"
        reports[run] = {"metrics": metrics, "source_matrices": by_source(rows, receipts),
                        "bundle_sha256": digest, "weights_sha256": bundle["weights_sha256"],
                        "predictions_sha256": file_hash(receipt_file)}
    write_json(result / "comparison.json", attempt | {
        "completed_utc": datetime.now(timezone.utc).isoformat(), "reports": reports,
        "rows_scored_per_candidate": len(rows), "production_authorized": False,
    })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--seal-sha256", required=True)
    parser.add_argument("--experiment", type=Path, required=True)
    parser.add_argument("--result", type=Path, required=True)
    args = parser.parse_args()
    torch.set_num_threads(4)
    torch.use_deterministic_algorithms(True)
    compare(args.dataset, args.seal_sha256, args.experiment, args.result)


if __name__ == "__main__":
    main()
