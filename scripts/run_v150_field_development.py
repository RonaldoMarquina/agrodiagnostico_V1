"""Train a private v1.5 field candidate and compare it with frozen references."""

import argparse
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
import platform
import resource

from PIL import __version__ as pillow_version
import torch
import torchvision
from safetensors.torch import save_file

from compare_v150_frozen_val import CANDIDATES, by_source, verify_val
from run_v150_expanded_development import OBSERVED_PANEL_HASH, load_comparison
from run_v150_field_experiment import (
    DIRECT_RESIZE, FOLDS, INITIAL_WEIGHTS, SEED, SPEC, TECHNICAL_CLASSES,
    field_tensor, file_hash, fit_candidate, load_controlled, prediction_trace, read_image,
    read_json, score, val_rank, val_report, write_json, write_prediction_receipt,
)

FIELD_SEAL = "field-val-comparison/frozen-val"
OBSERVED = "external-base-preflight/candidate-panel.json"
OBSERVED_SOURCES = {
    "10.57745/D6DVD5/v4": ("CC-BY-NC", {TECHNICAL_CLASSES[0]}),
    "10.17632/ptz377bwb8.1": ("CC-BY-4.0", set(TECHNICAL_CLASSES[1:3])),
    "10.17632/bwh3zbpkpv.1": ("CC-BY-4.0", {TECHNICAL_CLASSES[3]}),
}


def visual_collision(row, controls):
    key = int(row["dhash"], 16)
    for other in controls:
        if row["sha256"] == other["sha256"]:
            return ("DUPLICATE_SHA256", other["sha256"])
        if (key ^ int(other["dhash"], 16)).bit_count() <= 6:
            return ("POTENTIAL_DUPLICATE_DHASH", other["sha256"])
    return None


def observed_train_rows(rows, partitions, challenge):
    by_fold = {fold: partitions[fold][0] for fold in FOLDS}
    val = by_fold["VAL_CAL"] + by_fold["VAL_DEC"] + challenge
    val_sources = {row["source"] for row in val}
    val_groups = {row["split_group"] for row in val}
    controls = by_fold["TRAIN"] + val
    admitted, decisions = [], []
    for original in rows:
        license_code, labels = OBSERVED_SOURCES[original["source"]]
        if (not all(original.get(key) for key in (
                "capture_group", "url", "attribution", "sha256", "dhash", "path",
                "license_evidence_url", "label_review", "preflight"))
                or original["license"] != license_code or original["label"] not in labels
                or original["source"] in val_sources):
            raise ValueError("Procedencia observada incompatible con TRAIN")
        group = (original["capture_group"] if license_code == "CC-BY-NC" else
                 f"{original['source']}-TRAIN-FIELD-BLOCK")
        if group in val_groups:
            raise ValueError("Bloque de captura compartido con VAL")
        row = original | {"image_id": f"observed:{original['source']}:{original['path']}",
                          "stratum_code": original["label"], "split_group": group, "split": "TRAIN",
                          "previous_role": "OBSERVED_EXPLORATORY_PANEL",
                          "usage_scope": "ACADEMIC_LOCAL_NONCOMMERCIAL"}
        collision = visual_collision(row, controls)
        if collision:
            decisions.append(row | {"admission": "EXCLUDED", "reason": collision[0],
                                    "collision_sha256": collision[1]})
        else:
            row |= {"admission": "ADMITTED", "reason": "LICENSED_OBSERVED_FOR_ACADEMIC_DEVELOPMENT"}
            admitted.append(row)
            decisions.append(row)
            controls.append(row)
    return admitted, decisions


def summary(rows):
    return [
        {"class": label, "photos": count, "groups": len({row["split_group"] for row in rows
                                                         if row["stratum_code"] == label})}
        for label, count in Counter(row["stratum_code"] for row in rows).items()
    ]


def compare(rows, logits, bundle):
    temperature, threshold = bundle["temperature"], bundle["threshold"]
    traces = [prediction_trace(row, values, temperature, threshold) for row, values in zip(rows, logits)]
    return val_report(rows, logits, temperature, threshold) | {"source_matrices": by_source(rows, traces)}


def run(root, field_seal_hash, output):
    observed_path = root / OBSERVED
    checkpoint = root / "base/mobilenet_v3_small-047dcff4.pth"
    if file_hash(checkpoint) != INITIAL_WEIGHTS:
        raise ValueError("Checkpoint ImageNet alterado")
    challenge, challenge_seal = verify_val(root / FIELD_SEAL, field_seal_hash)
    if file_hash(observed_path) != OBSERVED_PANEL_HASH:
        raise ValueError("Inventario observado alterado")
    reference_path = root / "run-02/bundle.json"
    _, reference = load_controlled(reference_path, CANDIDATES["run-02"][0])
    partitions, _ = load_comparison(root / "development-v2", root / "development-v3",
                                    observed_path, reference)
    additions, decisions = observed_train_rows(read_json(observed_path)["rows"], partitions, challenge)
    added_inputs = torch.stack([field_tensor(read_image(observed_path.parent / "photos", row["sha256"]),
                                             "TRAIN") for row in additions])
    added_labels = torch.tensor([TECHNICAL_CLASSES.index(row["stratum_code"]) for row in additions])
    train_rows, inputs, targets = partitions["TRAIN"]
    partitions["TRAIN"] = train_rows + additions, torch.cat((inputs, added_inputs)), torch.cat((targets, added_labels))
    output.mkdir(mode=0o700)
    for fold, (rows, _, _) in partitions.items():
        write_json(output / f"{fold}.json", rows)
    write_json(output / "observed-admission.json", decisions)
    hashes = {fold: file_hash(output / f"{fold}.json") for fold in FOLDS}
    write_json(output / "plan.json", {
        "scope": "EXPERIMENTAL_DEVELOPMENT_ONLY", "production_authorized": False,
        "seed": SEED, "epochs": 6, "phases": {"HEAD": 2, "FINE_TUNE": 4},
        "sampler": "80 por clase y época, distribuidas primero por fuente y después por bloque",
        "preprocessing": DIRECT_RESIZE, "train_augment": "Volteo horizontal de lotes TRAIN",
        "selection": "VAL_CAL temperatura NLL; VAL_DEC val_rank (límites, recall mínimo, F1, "
                     "tasas de publicación de sanas y otros, ECE, umbral). "
                     "La VAL de 84 fotos conserva el alcance de comparación sin ajuste.",
        "initial_weights_sha256": INITIAL_WEIGHTS,
        "manifest_sha256": hashes, "observed_sha256": OBSERVED_PANEL_HASH,
        "challenge_seal_sha256": field_seal_hash, "challenge_sha256": challenge_seal["val_sha256"],
        "observed_admission_sha256": file_hash(output / "observed-admission.json"),
        "training_implementation_sha256": file_hash(Path(__file__).with_name("run_v150_field_experiment.py")),
        "python": platform.python_version(), "torch": torch.__version__,
        "torchvision": torchvision.__version__, "pillow": pillow_version,
        "threads": torch.get_num_threads(), "machine": platform.machine(),
    })
    initial = torch.load(checkpoint, map_location="cpu", weights_only=True)
    best, state, history, final_logits = fit_candidate("base", partitions, initial, 6, paired=True)
    weights = output / "base.safetensors"
    save_file(state, str(weights))
    new_bundle = output / "bundle.json"
    write_json(new_bundle, {
        "status": "CONTROLLED_TEST_ONLY", "production_authorized": False, "winner": "balanced_observed",
        "architecture": "mobilenet_v3_small", "preprocessing_recipe": DIRECT_RESIZE,
        "preprocessing": SPEC.to_dict(), "weights_file": weights.name, "weights_sha256": file_hash(weights),
        "temperature": best["temperature"], "threshold": best["threshold"],
        "class_map": list(TECHNICAL_CLASSES), "manifest_sha256": hashes,
        "selection": "VAL_CAL_AND_VAL_DEC_ONLY", "usage_scope": "ACADEMIC_LOCAL_NONCOMMERCIAL",
        "epoch": best["epoch"], "experiment_plan_sha256": file_hash(output / "plan.json"),
    })
    write_json(output / "training.json", {
        "selected": best, "epochs": history, "bundle_sha256": file_hash(new_bundle),
        "membership": {fold: summary(partitions[fold][0]) for fold in FOLDS},
        "observed_admitted": summary(additions),
        "observed_exclusions": dict(Counter(row["reason"] for row in decisions if row["admission"] == "EXCLUDED")),
        "max_rss_mib": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024,
        "selected_receipts": {
            fold: write_prediction_receipt(output / f"selected-{fold}.json", partitions[fold][0], logits,
                                           best["temperature"], best["threshold"])
            for fold, logits in final_logits.items()
        },
    })
    reports = {}
    candidates = {run_id: (root / run_id / "bundle.json", digest)
                  for run_id, (digest, _, _) in CANDIDATES.items()}
    candidates["run-04"] = (new_bundle, file_hash(new_bundle))
    val, inputs, _ = partitions["VAL_DEC"]
    challenge_inputs = torch.stack([field_tensor(read_image(root / FIELD_SEAL / "photos", row["sha256"]),
                                                 "VAL") for row in challenge])
    for label, (bundle_path, digest) in candidates.items():
        model, bundle = load_controlled(bundle_path, digest)
        if bundle["preprocessing_recipe"] != DIRECT_RESIZE:
            raise ValueError("Preprocesado de la comparación incompatible")
        val_logits, challenge_logits = score(model, inputs), score(model, challenge_inputs)
        policy = (bundle["temperature"], bundle["threshold"])
        reports[label] = {"VAL_DEC": compare(val, val_logits, bundle),
                          "VAL_FIELD_COMPARISON": compare(challenge, challenge_logits, bundle),
                          "VAL_FIELD_receipt": write_prediction_receipt(
                              output / f"{label}-VAL-field.json", challenge, challenge_logits, *policy),
                          "VAL_DEC_receipt": write_prediction_receipt(
                              output / f"{label}-VAL-dec.json", val, val_logits, *policy),
                          "bundle_sha256": digest}
    selected = max(reports, key=lambda label: val_rank(reports[label]["VAL_DEC"]))
    write_json(output / "comparison.json", {"reports": reports, "selected_exploratory": selected,
                 "externally_evaluated": False, "selection_scope": "VAL_DEC_ONLY",
                 "frozen_at_utc": datetime.now(timezone.utc).isoformat()})
    print(f"Seleccionado para exploración: {selected} ({candidates[selected][1]})", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--field-seal-sha256", required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    torch.set_num_threads(4)
    torch.use_deterministic_algorithms(True)
    run(args.root, args.field_seal_sha256, args.output)


if __name__ == "__main__":
    main()
