"""Train or exercise an isolated v1.5.0 field experiment on CPU."""

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import platform
import random
import resource
import statistics
import time

import PIL
from PIL import Image, ImageOps
import safetensors
from safetensors.torch import load_file, save_file
import torch
from torch import nn
from torch.nn import functional as F
import torchvision
from torchvision.models import mobilenet_v3_small
from torchvision.transforms.functional import pil_to_tensor

from agro_ml.data.tensor_preprocessing import TensorSpec, decode_image_to_rgb, image_to_tensor
from agro_ml.v141_training import (
    PUBLISHABLE_CLASSES, TECHNICAL_CLASSES, balanced_epoch_indices,
    choose_temperature, evaluate, probabilities, visible_decision,
)
from agro_ml.v142_transfer import build_pretrained_model, configure_phase, set_training_mode


FOLDS = ("TRAIN", "VAL_CAL", "VAL_DEC")
SOURCES = {"10.5281/zenodo.8286529", "10.15468/gtebaa"}
INITIAL_WEIGHTS = "047dcff4addef86ea5bc2eff13c9614dc11f47ab1160d0a71a25e7db994f4e1f"
SEED = 1502026
SPEC = TensorSpec(width=224, height=224, min_dimension=200, max_dimension=6000)
THRESHOLDS = tuple(n / 20 for n in range(5, 20))
BATCH_SIZE = 32
SOURCE_ROLES = Path(__file__).resolve().parents[1] / "ml/manifests/source-roles.v1.5.json"
DIGIGREEN = "DigiGreen/Crop_Disease_Images"
DIRECT_RESIZE = "DIRECT_RESIZE_224"
ASPECT_FIT = "ASPECT_FIT_224_NEUTRAL_PAD"


def read_json(path):
    return json.loads(path.read_bytes())


def write_json(path, obj):
    path.write_text(json.dumps(obj, indent=2, allow_nan=False) + "\n")


def file_hash(path):
    return sha256(path.read_bytes()).hexdigest()


def read_image(directory, digest):
    if len(digest) != 64 or any(c not in "0123456789abcdef" for c in digest):
        raise ValueError("SHA-256 de imagen inválido")
    path = directory / f"{digest}.jpg"
    if path.is_symlink() or path.resolve().parent != directory.resolve():
        raise ValueError("Ruta de imagen fuera del lote")
    payload = path.read_bytes()
    if sha256(payload).hexdigest() != digest:
        raise ValueError("Imagen no coincide con su SHA-256")
    return payload


def field_tensor(payload, split, recipe=DIRECT_RESIZE):
    if recipe == DIRECT_RESIZE:
        return image_to_tensor(payload, SPEC, split=split)
    if recipe != ASPECT_FIT or split not in {"TRAIN", "VAL", "EXTERNAL", "INFERENCE"}:
        raise ValueError("Preprocesado o partición experimental inválidos")
    rgb, _ = decode_image_to_rgb(payload, SPEC)
    size = (SPEC.width, SPEC.height)
    scaled = ImageOps.contain(rgb, size, Image.Resampling.BILINEAR)
    fill = tuple(round(255 * channel) for channel in SPEC.mean)
    canvas = Image.new("RGB", size, fill)
    canvas.paste(scaled, ((size[0] - scaled.width) // 2, (size[1] - scaled.height) // 2))
    value = pil_to_tensor(canvas).float() / 255
    return (value - torch.tensor(SPEC.mean).view(3, 1, 1)) / torch.tensor(SPEC.std).view(3, 1, 1)


def train_scale_and_light(images, split, generator):
    if split != "TRAIN":
        raise ValueError("Aumentos de escala e iluminación solo permitidos en TRAIN")
    if images.device.type != "cpu" or generator.device.type != "cpu":
        raise ValueError("La corrida experimental usa CPU")
    scale = torch.rand(len(images), generator=generator) * 0.30 + 0.85
    brightness = torch.rand(len(images), generator=generator) * 0.30 + 0.85
    transforms = images.new_zeros((len(images), 2, 3))
    transforms[:, 0, 0] = transforms[:, 1, 1] = scale.reciprocal()
    grid = F.affine_grid(transforms, images.size(), align_corners=False)
    resized = F.grid_sample(images, grid, mode="bilinear", align_corners=False)
    mean = images.new_tensor(SPEC.mean).view(1, 3, 1, 1)
    std = images.new_tensor(SPEC.std).view(1, 3, 1, 1)
    return (((resized * std + mean) * brightness.view(-1, 1, 1, 1)).clamp(0, 1) - mean) / std


def source_balanced_indices(rows, seed):
    groups = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    for index, row in enumerate(rows):
        groups[row["stratum_code"]][row["source"]][row["split_group"]].append(index)
    rng = random.Random(seed)
    selected = []
    for label in TECHNICAL_CLASSES:
        sources = sorted(groups[label])
        if not sources:
            raise ValueError("Clase sin imágenes TRAIN")
        rng.shuffle(sources)
        for i, source in enumerate(sources):
            allocation = 80 // len(sources) + (i < 80 % len(sources))
            blocks = sorted(groups[label][source])
            chosen = []
            while len(chosen) < allocation:
                rng.shuffle(blocks)
                chosen.extend(blocks[:allocation - len(chosen)])
            selected.extend(rng.choice(groups[label][source][block]) for block in chosen)
    rng.shuffle(selected)
    return selected


def load_development(dataset, recipe=DIRECT_RESIZE):
    snapshot = read_json(dataset / "snapshot.json")
    if snapshot["status"] != "EXPERIMENTAL_DEVELOPMENT_ONLY":
        raise ValueError("Inventario experimental inválido")
    seen_hashes = set()
    group_folds = {}
    partitions = {}
    digigreen_role = read_json(SOURCE_ROLES)["sources"][DIGIGREEN]
    for fold in FOLDS:
        path = dataset / f"{fold}.json"
        if path.is_symlink() or file_hash(path) != snapshot["manifest_sha256"][fold]:
            raise ValueError(f"Manifiesto alterado {fold}")
        rows = read_json(path)
        tensors = []
        if set(row["stratum_code"] for row in rows) != set(TECHNICAL_CLASSES):
            raise ValueError(f"Estratos incompletos {fold}")
        for row in rows:
            source = row["source"]
            source_allowed = source in SOURCES or (
                source == DIGIGREEN and fold == "TRAIN"
                and digigreen_role["training_admission"] == "EXPERIMENTAL_TRAIN_ONLY"
                and row.get("revision") == digigreen_role["revision"]
                and row["split_group"] == "DIGIGREEN_CAPTURE_GROUPS_UNKNOWN"
                and row["license"] == "CC-BY-4.0"
            )
            if not source_allowed or not row["split_group"] or row["split"] != fold:
                raise ValueError("Fuente, bloque o partición inválida")
            if not row["url"] or not row["attribution"] or row["license"] not in {
                "CC-BY-4.0", "CC-BY-SA-2.0",
            }:
                raise ValueError("Falta procedencia por archivo")
            digest = row["sha256"]
            if digest in seen_hashes or group_folds.setdefault(row["split_group"], fold) != fold:
                raise ValueError("SHA-256 repetido o bloque cruzado")
            seen_hashes.add(digest)
            split = "TRAIN" if fold == "TRAIN" else "VAL"
            tensors.append(field_tensor(read_image(dataset / "photos", digest), split, recipe))
        labels = torch.tensor([TECHNICAL_CLASSES.index(row["stratum_code"]) for row in rows])
        partitions[fold] = rows, torch.stack(tensors), labels
    return partitions, snapshot


def score(model, tensors):
    model.eval()
    with torch.inference_mode():
        return torch.cat([model(batch) for batch in tensors.split(BATCH_SIZE)]).tolist()


def prediction_trace(row, logits, temperature, threshold):
    probs = probabilities(logits, temperature)
    candidate = max(range(len(probs)), key=probs.__getitem__)
    visible = visible_decision(probs, threshold)
    reason = None
    if visible is None:
        reason = "REJECT_CLASS_ARGMAX" if candidate >= len(PUBLISHABLE_CLASSES) else "BELOW_THRESHOLD"
    return {
        "image_id": row["image_id"], "sha256": row["sha256"], "truth": row["stratum_code"],
        "split_group": row["split_group"], "logits": logits, "probabilities": probs,
        "argmax": TECHNICAL_CLASSES[candidate], "confidence": probs[candidate],
        "visible": PUBLISHABLE_CLASSES[visible] if visible is not None else "NO_CONCLUYENTE",
        "abstention_cause": reason,
    }


def write_prediction_receipt(path, rows, logits, temperature, threshold):
    if len(rows) != len(logits):
        raise ValueError("Predicciones incompletas para el manifiesto")
    write_json(path, {
        "class_map": list(TECHNICAL_CLASSES), "temperature": temperature, "threshold": threshold,
        "predictions": [prediction_trace(row, values, temperature, threshold)
                        for row, values in zip(rows, logits)],
    })
    return {"file": path.name, "sha256": file_hash(path)}


def val_report(rows, logits, temperature, threshold):
    report = evaluate(rows, logits, temperature, threshold)
    predictions = report.pop("predictions")
    by_class = report["counts"]
    negatives = [by_class[name] for name in TECHNICAL_CLASSES[2:]]
    early_recall, late_recall = (report["per_class"][name]["recall"] for name in PUBLISHABLE_CLASSES)
    coverage = report["coverage"]["rate"]
    risk = report["selective_error"]["rate"]
    healthy_rate, other_rate = (row["accepted"] / row["photos"] for row in negatives)
    report["reference_checks"] = {
        "macro_f1": report["macro_f1"] >= 0.80, "recall_early": early_recall >= 0.80,
        "recall_late": late_recall >= 0.80, "coverage": coverage >= 0.70,
        "risk": risk is not None and risk <= 0.10, "healthy_accepted": healthy_rate <= 0.10,
        "other_accepted": other_rate <= 0.05, "ece": report["ece_four_class"] <= 0.15,
    }
    report["abstention"] = {"numerator": sum(row["abstained"] for row in by_class.values()),
                            "denominator": len(rows)}
    report["technical_brier"] = sum(
        sum((p - (name == row["stratum_code"])) ** 2
            for name, p in zip(TECHNICAL_CLASSES, prediction["probabilities"]))
        for row, prediction in zip(rows, predictions)
    ) / len(rows)
    return report


def val_rank(report):
    by_class = report["counts"]
    recalls = [row["recall"] for row in report["per_class"].values()]
    healthy, other = (by_class[name] for name in TECHNICAL_CLASSES[2:])
    return (all(report["reference_checks"].values()), min(recalls), report["macro_f1"],
            -healthy["accepted"] / healthy["photos"], -other["accepted"] / other["photos"],
            -report["ece_four_class"], report["threshold"])


def fit_candidate(mode, partitions, initial, epochs, *, paired=False):
    train_rows, train_inputs, train_targets = partitions["TRAIN"]
    cal_rows, cal_inputs, _ = partitions["VAL_CAL"]
    val_rows, val_inputs, _ = partitions["VAL_DEC"]
    model = build_pretrained_model(initial, seed=SEED)
    weights = 1 / train_targets.bincount().float()
    weights /= weights.mean()
    criterion = nn.CrossEntropyLoss(weight=weights if mode == "weighted" else None)
    best, state, selected_logits = None, None, None
    records = []
    for epoch in range(epochs):
        started = time.monotonic()
        if epoch in {0, 2}:
            phase = "HEAD" if epoch == 0 else "FINE_TUNE"
            optimizer = torch.optim.AdamW(configure_phase(model, phase))
        set_training_mode(model)
        if paired:
            indices = source_balanced_indices(train_rows, SEED + epoch)
        elif mode == "weighted":
            generator = torch.Generator().manual_seed(SEED + epoch)
            indices = torch.randperm(len(train_rows), generator=generator)[:320].tolist()
        else:
            indices, _ = balanced_epoch_indices(train_rows, seed=SEED + epoch)
        augment = torch.Generator().manual_seed(SEED + 10000 + epoch)
        total_loss = 0.0
        for batch in torch.tensor(indices).split(BATCH_SIZE):
            examples = train_inputs[batch]
            if (epoch + int(batch[0])) % 2 == 0:
                examples = examples.flip(-1)
            if mode == "aspect":
                examples = train_scale_and_light(examples, "TRAIN", augment)
            optimizer.zero_grad()
            loss = criterion(model(examples), train_targets[batch])
            loss.backward()
            optimizer.step()
            total_loss += float(loss.detach()) * len(batch)
        cal_logits = score(model, cal_inputs)
        val_logits = score(model, val_inputs)
        temperature = choose_temperature(cal_rows, cal_logits)
        trial = max((val_report(val_rows, val_logits, temperature, threshold)
                     for threshold in THRESHOLDS), key=val_rank)
        trial.update(epoch=epoch+1, phase=phase, train_loss=total_loss/len(indices),
                     exposures=dict(Counter(train_rows[i]["stratum_code"] for i in indices)),
                     exposures_by_class_source={
                         label: dict(Counter(train_rows[i]["source"] for i in indices
                                             if train_rows[i]["stratum_code"] == label))
                         for label in TECHNICAL_CLASSES
                     },
                     wall_seconds=round(time.monotonic()-started, 3))
        records.append(trial)
        print(json.dumps(dict(candidate=mode, epoch=epoch+1, f1=trial["macro_f1"],
                              loss=trial["train_loss"], seconds=trial["wall_seconds"])), flush=True)
        if best is None or val_rank(trial) > val_rank(best):
            best = trial
            state = {name: tensor.detach().cpu().clone().contiguous()
                     for name, tensor in model.state_dict().items()}
            selected_logits = {"VAL_CAL": cal_logits, "VAL_DEC": val_logits}
    return best, state, records, selected_logits


def train(dataset, checkpoint, output, epochs, *, compare_aspect=False):
    output.mkdir(mode=0o700)
    if file_hash(checkpoint) != INITIAL_WEIGHTS:
        raise ValueError("Checkpoint inicial incompatible")
    initial = torch.load(checkpoint, map_location="cpu", weights_only=True)
    plan = {"base": DIRECT_RESIZE, "aspect": ASPECT_FIT} if compare_aspect else {
        "weighted": DIRECT_RESIZE, "balanced": DIRECT_RESIZE,
    }
    partitions, snapshot = load_development(dataset)
    results, candidates = {}, {}
    for mode, recipe in plan.items():
        if recipe != DIRECT_RESIZE:
            partitions, variant_snapshot = load_development(dataset, recipe)
            if variant_snapshot != snapshot:
                raise ValueError("El inventario debe ser idéntico para los dos brazos")
        best, state, history, logits = fit_candidate(mode, partitions, initial, epochs,
                                                      paired=compare_aspect)
        weights = output / f"{mode}.safetensors"
        save_file(state, str(weights))
        results[mode] = {"selected": best, "epochs": history, "weights_sha256": file_hash(weights),
                         "preprocessing_recipe": recipe}
        results[mode]["selected_predictions"] = {
            split: write_prediction_receipt(
                output / f"{mode}-{split}-predictions.json", partitions[split][0],
                values, best["temperature"], best["threshold"],
            )
            for split, values in logits.items()
        }
        candidates[mode] = weights
        write_json(output / f"{mode}-validation.json", results[mode])
    winner = max(results, key=lambda mode: val_rank(results[mode]["selected"]))
    selected = results[winner]["selected"]
    bundle = {
        "status": "CONTROLLED_TEST_ONLY", "production_authorized": False, "winner": winner,
        "architecture": "mobilenet_v3_small", "preprocessing": SPEC.to_dict(),
        "preprocessing_recipe": plan[winner],
        "weights_file": candidates[winner].name, "weights_sha256": file_hash(candidates[winner]),
        "class_map": list(TECHNICAL_CLASSES), "temperature": selected["temperature"],
        "threshold": selected["threshold"], "selection": "VAL_CAL_AND_VAL_DEC_ONLY",
        "manifest_sha256": snapshot["manifest_sha256"],
    }
    write_json(output / "bundle.json", bundle)
    write_json(output / "validation.json", {
        "date_utc": datetime.now(timezone.utc).isoformat(), "seed": SEED,
        "snapshot_sha256": file_hash(dataset / "snapshot.json"),
        "initial_weights_sha256": INITIAL_WEIGHTS, "bundle_sha256": file_hash(output/"bundle.json"),
        "winner": winner, "validation_split": "VAL_DEC", "candidates": results,
        "resources": {"threads": torch.get_num_threads(), "machine": platform.machine(),
                      "max_rss_mib": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1)},
        "dependencies": {"python": platform.python_version(), "torch": torch.__version__,
                         "torchvision": torchvision.__version__, "pillow": PIL.__version__,
                         "safetensors": safetensors.__version__},
    })
    print(json.dumps({"winner": winner, "bundle_sha256": file_hash(output / "bundle.json")}))


def load_controlled(bundle_path, expected_sha256):
    if file_hash(bundle_path) != expected_sha256:
        raise ValueError("Bundle experimental alterado")
    bundle = read_json(bundle_path)
    if (bundle["status"] != "CONTROLLED_TEST_ONLY" or bundle["production_authorized"] is not False
            or bundle["class_map"] != list(TECHNICAL_CLASSES)
            or bundle["architecture"] != "mobilenet_v3_small"
            or bundle["preprocessing"] != SPEC.to_dict()
            or bundle.get("preprocessing_recipe", DIRECT_RESIZE) not in {DIRECT_RESIZE, ASPECT_FIT}
            or bundle["weights_file"] not in {
                "weighted.safetensors", "balanced.safetensors", "base.safetensors", "aspect.safetensors",
            }):
        raise ValueError("Contrato del bundle experimental inválido")
    weights = bundle_path.parent / bundle["weights_file"]
    if weights.is_symlink() or file_hash(weights) != bundle["weights_sha256"]:
        raise ValueError("Pesos experimentales alterados")
    model = mobilenet_v3_small(weights=None)
    model.classifier[-1] = nn.Linear(model.classifier[-1].in_features, len(TECHNICAL_CLASSES))
    model.load_state_dict(load_file(str(weights)), strict=True)
    return model.eval(), bundle


def control(bundle_path, expected_sha256, image_path):
    model, bundle = load_controlled(bundle_path, expected_sha256)
    start = time.monotonic()
    tensor = field_tensor(image_path.read_bytes(), "INFERENCE",
                          bundle.get("preprocessing_recipe", DIRECT_RESIZE))
    logits = score(model, tensor.unsqueeze(0))[0]
    probs = probabilities(logits, bundle["temperature"])
    visible_decision(probs, bundle["threshold"])
    return {"status": "NO_CONCLUYENTE", "diagnosis": None, "mode": "DEMONSTRATION",
            "message": "Diagnóstico real deshabilitado.",
            "controlled_preprocessing_and_inference_ms": round((time.monotonic()-start)*1000, 2)}


def external(bundle_path, bundle_hash, dataset, seal_hash):
    """Evaluate a new exploratory lot once, with the VAL policy frozen."""
    seal_path = dataset / "seal.json"
    if file_hash(seal_path) != seal_hash:
        raise ValueError("Sello EXTERNAL alterado")
    seal = read_json(seal_path)
    manifest = dataset / "manifest.json"
    if (seal["purpose"] != "EXPLORATORY_EXTERNAL_ONLY" or seal["bundle_sha256"] != bundle_hash
            or seal["manifest_sha256"] != file_hash(manifest)):
        raise ValueError("Sello incompatible con el candidato congelado")
    rows = read_json(manifest)
    require_external_eligible_sources(rows, read_json(SOURCE_ROLES))
    if ({r["stratum_code"] for r in rows} != set(TECHNICAL_CLASSES)
            or len({r["sha256"] for r in rows}) != len(rows)
            or any(r["split"] != "EXTERNAL" or r["license"] != "CC-BY-4.0"
                   or not r["attribution"] or not r["url"] for r in rows)):
        raise ValueError("Manifiesto exploratorio inválido")
    model, bundle = load_controlled(bundle_path, bundle_hash)
    entry = {"bundle_sha256": bundle_hash, "seal_sha256": seal_hash,
             "started_utc": datetime.now(timezone.utc).isoformat()}
    with (dataset / "attempt.json").open("x") as stream:
        json.dump(entry, stream, indent=2)
    logits, timings, errors = [], [], []
    for row in rows:
        start = time.monotonic()
        try:
            tensor = field_tensor(read_image(dataset / "photos", row["sha256"]), "EXTERNAL",
                                  bundle.get("preprocessing_recipe", DIRECT_RESIZE))
            logits.append(score(model, tensor.unsqueeze(0))[0])
        except (OSError, ValueError, RuntimeError) as exc:
            errors.append({"image_id": row["image_id"], "error": str(exc)})
        timings.append((time.monotonic() - start) * 1000)
    report = dict(entry, evaluation="EXPLORATORY_EXTERNAL_ONLY", g2_credit=False, errors=errors)
    if not errors:
        metrics = val_report(rows, logits, bundle["temperature"], bundle["threshold"])
        metrics.pop("reference_checks")
        metrics["split"] = "EXTERNAL"
        report["metrics"] = metrics
        report["predictions"] = write_prediction_receipt(
            dataset / "predictions.json", rows, logits, bundle["temperature"], bundle["threshold"],
        )
    report["cpu"] = {"median_ms": statistics.median(timings),
                     "p95_ms": statistics.quantiles(timings, n=20, method="inclusive")[18],
                     "max_rss_mib": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1)}
    write_json(dataset / "evaluation.json", report)
    print(json.dumps(report, ensure_ascii=False))


def require_external_eligible_sources(rows, registry):
    source_roles = registry["sources"]
    if any(not source_roles.get(row["source"], {}).get("eligible_for_future_external", False)
           for row in rows):
        raise ValueError("Fuente reservada para desarrollo o sin admisión EXTERNAL")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--threads", type=int, default=4)
    actions = parser.add_subparsers(dest="action", required=True)
    training = actions.add_parser("train")
    training.add_argument("--dataset", type=Path, required=True)
    training.add_argument("--checkpoint", type=Path, required=True)
    training.add_argument("--output", type=Path, required=True)
    training.add_argument("--epochs", type=int, default=6)
    training.add_argument("--compare-aspect", action="store_true")
    testing = actions.add_parser("control")
    testing.add_argument("--bundle", type=Path, required=True)
    testing.add_argument("--sha256", required=True)
    testing.add_argument("--image", type=Path, required=True)
    evaluation = actions.add_parser("external")
    evaluation.add_argument("--bundle", type=Path, required=True)
    evaluation.add_argument("--sha256", required=True)
    evaluation.add_argument("--dataset", type=Path, required=True)
    evaluation.add_argument("--seal-sha256", required=True)
    args = parser.parse_args()
    torch.set_num_threads(args.threads)
    torch.use_deterministic_algorithms(True)
    if args.action == "train":
        train(args.dataset, args.checkpoint, args.output, args.epochs, compare_aspect=args.compare_aspect)
    elif args.action == "control":
        print(json.dumps(control(args.bundle, args.sha256, args.image), ensure_ascii=False))
    else:
        external(args.bundle, args.sha256, args.dataset, args.seal_sha256)


if __name__ == "__main__":
    main()
