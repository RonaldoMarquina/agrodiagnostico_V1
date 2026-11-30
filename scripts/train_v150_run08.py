"""Run-08: Expanded multi-source field TRAIN + strong field augmentations + 4-architecture comparison."""
from collections import Counter, defaultdict
import csv
import hashlib
import json
import math
from pathlib import Path
import random
import statistics
import time

from PIL import Image, ImageOps
from safetensors.torch import save_file
import torch
from torch import nn
from torchvision import models
from torchvision.transforms import v2 as T

from agro_ml.v141_training import TECHNICAL_CLASSES, choose_temperature
from audit_v150_cajamarca_errors import ROOT, digest, photo, read, write
from compare_v150_rejection import verify_folds
from compare_v150_run07 import framing_metrics
from evaluate_v150_cajamarca import dhash
from report_v150_rejection import EARLY, HEALTHY, LATE, OTHER, OUTPUTS, choose, matrix, metrics, replay
from run_v150_field_experiment import (
    ASPECT_FIT, INITIAL_WEIGHTS, SEED, SPEC, THRESHOLDS,
    decode_image_to_rgb, field_tensor, score, val_rank, val_report, write_prediction_receipt,
)

DEST = ROOT / "run-08"
PREP8 = ROOT / "run-08-prep"
SHEETS8 = PREP8 / "sheets"
RUN05 = ROOT / "run-05-heldout"
RUN07 = ROOT / "run-07"
CHALLENGE = "field-val-comparison/frozen-val/VAL.json"
INAT_R04 = "iNaturalist:2026-11-28:field-foliage"
REF_RUN05_RESULTS_SHA256 = "1c615a3122041ce382eb8f6711f0f9a4e1797f4897cfd47fc0aa9116fd757f9c"

# Visually screened indices on run-08-prep/sheets/{healthy,other,late}-*.jpg:
HEALTHY_V2_ADMIT_INDICES = {
    # healthy-1.jpg (15 whole-plant healthy potato photos)
    5, 8, 9, 10, 12, 14, 16, 17, 19, 25, 26, 27, 30, 34, 35,
    # healthy-2.jpg (25 whole-plant healthy potato photos)
    36, 37, 38, 39, 40, 43, 44, 45, 46, 47, 49, 50, 51, 53, 54,
    55, 59, 60, 61, 62, 63, 64, 65, 68, 70,
    # healthy-3.jpg (16 whole-plant healthy potato photos)
    72, 75, 76, 77, 78, 80, 81, 86, 89, 90, 91, 92, 93, 96, 97, 99,
}
OTHER_V2_ADMIT_INDICES = {
    # other-1.jpg (20 Capsicum annuum field foliage photos)
    0, 1, 2, 3, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
    # other-2.jpg (20 Solanum lycopersicum field foliage photos)
    39, 41, 42, 44, 45, 47, 48, 50, 51, 52, 53, 54, 55, 56, 57, 58, 60, 61, 62, 63,
}
LATE_V2_ADMIT_INDICES = {
    # Visually + metadata confirmed potato foliage with Phytophthora infestans (including INIA Santa Rosa)
    33, 34, 41, 45, 46, 49,
}

ARCHITECTURES = [
    ("mobilenet_v3_small", "mobilenet_v3_small-047dcff4.pth", INITIAL_WEIGHTS),
    ("mobilenet_v3_large", "mobilenet_v3_large-5c1a4163.pth", "5c1a4163"),
    ("resnet18", "resnet18-f37072fd.pth", "f37072fd"),
    ("efficientnet_b0", "efficientnet_b0_rwightman-7f5810bc.pth", "7f5810bc"),
]

EPOCHS = 16
HEAD_EPOCHS = 3
EXPOSURES_PER_CLASS = 240  # 960 exposures / epoch across 4 classes
BATCH_SIZE = 32
LABEL_SMOOTHING = 0.08


def resolve_any_photo(row: dict, local_photos: Path) -> Path:
    for folder in (local_photos, RUN07 / "photos", PREP8 / "photos"):
        for ext in (".png", ".jpg"):
            cand = folder / f"{row['sha256']}{ext}"
            if cand.is_file():
                return cand
    return photo(row)


def sqrt_source_balanced_indices(rows: list, seed: int, per_class: int = EXPOSURES_PER_CLASS) -> list[int]:
    """Sample per_class indices per class using sqrt(n_source) weights and block balancing."""
    by_cls_src_blk = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    for idx, row in enumerate(rows):
        by_cls_src_blk[row["stratum_code"]][row["source"]][row["split_group"]].append(idx)

    rng = random.Random(seed)
    selected = []
    for label in TECHNICAL_CLASSES:
        sources = sorted(by_cls_src_blk[label])
        if not sources:
            raise ValueError(f"Empty TRAIN class {label}")
        sizes = {s: sum(len(v) for v in by_cls_src_blk[label][s].values()) for s in sources}
        raw_w = {s: math.sqrt(sizes[s]) for s in sources}
        total_w = sum(raw_w.values())
        alloc = {s: max(1, int(round(per_class * raw_w[s] / total_w))) for s in sources}
        # Cap tiny sources at max 4x repetition per epoch so 6-photo sources never overfit
        for s in sources:
            alloc[s] = min(alloc[s], sizes[s] * 4)
        # Adjust remainder to hit exact per_class using largest source
        diff = per_class - sum(alloc.values())
        largest = max(sources, key=lambda s: sizes[s])
        alloc[largest] += diff

        for s in sources:
            blocks = sorted(by_cls_src_blk[label][s])
            chosen_blocks = []
            need = alloc[s]
            while len(chosen_blocks) < need:
                rng.shuffle(blocks)
                chosen_blocks.extend(blocks[:need - len(chosen_blocks)])
            for blk in chosen_blocks:
                selected.append(rng.choice(by_cls_src_blk[label][s][blk]))

    rng.shuffle(selected)
    return selected


def build_backbone(arch: str, ckpt_path: Path, expected_prefix: str, seed: int) -> nn.Module:
    actual = digest(ckpt_path)
    if not actual.startswith(expected_prefix):
        raise ValueError(f"Checkpoint mismatch for {arch}: {actual}")
    state = torch.load(ckpt_path, map_location="cpu", weights_only=True)
    if arch == "mobilenet_v3_small":
        model = models.mobilenet_v3_small(weights=None)
        model.load_state_dict(state, strict=True)
        torch.manual_seed(seed)
        model.classifier[-1] = nn.Linear(model.classifier[-1].in_features, len(TECHNICAL_CLASSES))
    elif arch == "mobilenet_v3_large":
        model = models.mobilenet_v3_large(weights=None)
        model.load_state_dict(state, strict=True)
        torch.manual_seed(seed)
        model.classifier[-1] = nn.Linear(model.classifier[-1].in_features, len(TECHNICAL_CLASSES))
    elif arch == "resnet18":
        model = models.resnet18(weights=None)
        model.load_state_dict(state, strict=True)
        torch.manual_seed(seed)
        model.fc = nn.Sequential(nn.Dropout(0.25), nn.Linear(model.fc.in_features, len(TECHNICAL_CLASSES)))
    elif arch == "efficientnet_b0":
        model = models.efficientnet_b0(weights=None)
        model.load_state_dict(state, strict=True)
        torch.manual_seed(seed)
        model.classifier[-1] = nn.Linear(model.classifier[-1].in_features, len(TECHNICAL_CLASSES))
    else:
        raise ValueError(f"Unknown architecture: {arch}")
    return model.cpu()


def freeze_batch_norm(model: nn.Module) -> None:
    for module in model.modules():
        if isinstance(module, nn.BatchNorm2d):
            module.eval()
            for p in module.parameters():
                p.requires_grad = False


def configure_arch_phase(model: nn.Module, arch: str, phase: str) -> list[dict]:
    for p in model.parameters():
        p.requires_grad = False

    head = model.fc if arch == "resnet18" else model.classifier
    for p in head.parameters():
        p.requires_grad = True

    if phase == "HEAD":
        freeze_batch_norm(model)
        return [{"params": list(head.parameters()), "lr": 1.5e-3, "weight_decay": 1e-4}]

    if arch == "mobilenet_v3_small":
        unfreeze_modules = list(model.features.children())[4:]
    elif arch == "mobilenet_v3_large":
        unfreeze_modules = list(model.features.children())[8:]
    elif arch == "resnet18":
        unfreeze_modules = [model.layer2, model.layer3, model.layer4]
    elif arch == "efficientnet_b0":
        unfreeze_modules = list(model.features.children())[4:]
    else:
        raise ValueError(arch)

    backbone_params = []
    for mod in unfreeze_modules:
        for p in mod.parameters():
            p.requires_grad = True
            backbone_params.append(p)

    freeze_batch_norm(model)
    backbone_params = [p for p in backbone_params if p.requires_grad]
    head_params = [p for p in head.parameters() if p.requires_grad]
    return [
        {"params": backbone_params, "lr": 2e-4, "weight_decay": 1e-2},
        {"params": head_params, "lr": 6e-4, "weight_decay": 1e-2},
    ]


def build_train_augment():
    fill_rgb = [round(255 * c) for c in SPEC.mean]
    crop_tf = T.RandomResizedCrop(
        (SPEC.width, SPEC.height), scale=(0.55, 1.0), ratio=(0.75, 1.33), antialias=True
    )
    color_tf = T.ColorJitter(brightness=0.30, contrast=0.30, saturation=0.25, hue=0.04)
    rot_tf = T.RandomRotation(degrees=20, fill=fill_rgb)
    hflip = T.RandomHorizontalFlip(p=0.5)
    vflip = T.RandomVerticalFlip(p=0.3)
    erase = T.RandomErasing(p=0.20, scale=(0.02, 0.10), value=0.0)
    mean = torch.tensor(SPEC.mean).view(3, 1, 1)
    std = torch.tensor(SPEC.std).view(3, 1, 1)

    def transform_pil(img: Image.Image, rng: random.Random) -> torch.Tensor:
        if rng.random() < 0.50:
            aug = crop_tf(img)
        else:
            # Aspect-preserving pad with slight random zoom-in/out jitter
            w, h = img.size
            if rng.random() < 0.5:
                s = rng.uniform(0.80, 1.0)
                nw, nh = max(64, int(w * s)), max(64, int(h * s))
                x0 = rng.randint(0, max(0, w - nw))
                y0 = rng.randint(0, max(0, h - nh))
                img = img.crop((x0, y0, x0 + nw, y0 + nh))
            scaled = ImageOps.contain(img, (SPEC.width, SPEC.height), Image.Resampling.BILINEAR)
            canvas = Image.new("RGB", (SPEC.width, SPEC.height), tuple(fill_rgb))
            canvas.paste(scaled, ((SPEC.width - scaled.width) // 2, (SPEC.height - scaled.height) // 2))
            aug = canvas
        aug = hflip(vflip(rot_tf(color_tf(aug))))
        t = T.functional.to_image(aug).float() / 255.0
        t = (t - mean) / std
        t = erase(t)
        return t

    return transform_pil


def build_run08_dataset(local_photos: Path):
    # Verify run-05 immutability
    if digest(RUN05 / "results.json") != REF_RUN05_RESULTS_SHA256:
        raise ValueError("Historical run-05 results.json changed")

    folds = {
        "TRAIN": read("run-07/TRAIN.json"),
        "VAL_CAL": read("run-05-heldout/VAL_CAL.json"),
        "VAL_DEC": read("run-05-heldout/VAL_DEC.json"),
    }
    challenge = read(CHALLENGE)

    controls = [r for rows in folds.values() for r in rows] + challenge
    known_shas = {r["sha256"] for r in controls}
    known_dh = [int(r["dhash"], 16) for r in controls]
    val_groups = {r["split_group"] for r in folds["VAL_CAL"] + folds["VAL_DEC"] + challenge}

    lemberge_shas = set()
    for name in ("Alternaria_2019-manifest.json", "Alternaria_2022-manifest.json"):
        p = ROOT / "reserve-lemberge" / name
        if p.is_file():
            data = json.loads(p.read_bytes())
            rows_l = data if isinstance(data, list) else data.get("rows", [])
            lemberge_shas.update(r["sha256"] for r in rows_l if "sha256" in r)

    additions, ledger = [], []

    def try_admit(row: dict, raw_bytes: bytes | None, reason: str | None):
        nonlocal additions, ledger
        if reason is None and raw_bytes is not None:
            actual = hashlib.sha256(raw_bytes).hexdigest()
            if actual != row["sha256"]:
                raise ValueError(f"SHA mismatch for {row['image_id']}")
            rgb, meta = decode_image_to_rgb(raw_bytes, SPEC)
            dh = dhash(rgb)
            dh_int = int(dh, 16)
            if actual in known_shas or actual in lemberge_shas:
                reason = "DUPLICATE_OR_RESERVED_SHA256"
            elif any((dh_int ^ h).bit_count() <= 6 for h in known_dh):
                reason = "VISUALLY_SIMILAR_TO_EXISTING"
            elif row["split_group"] in val_groups:
                reason = "HELD_VALIDATION_GROUP"
            if reason is None:
                (local_photos / f"{actual}.jpg").write_bytes(raw_bytes)
                row = row | {
                    "dhash": dh,
                    "split": "TRAIN",
                    "width": rgb.width,
                    "height": rgb.height,
                    "format": meta.format,
                    "framing_metrics": framing_metrics(rgb),
                }
                known_shas.add(actual)
                known_dh.append(dh_int)
                additions.append(row)
        ledger.append(row | {
            "admission": "ADMITTED_DEVELOPMENT_TRAIN" if reason is None else "EXCLUDED",
            "reason": reason or "VERIFIED_RIGHTS_LABELS_VISUAL_AND_ISOLATION",
        })

    # 1. Previously audited 78 CC-BY iNaturalist OTHER_CROP photos from run-04-external
    for row in read("run-04-external/manifest.json"):
        if row["source"] != INAT_R04:
            continue
        if row["license"] != "CC-BY":
            raise ValueError("Unexpected non-CC-BY row in run-04-external")
        p = photo(row)
        try_admit(row | {"split": "TRAIN"}, p.read_bytes(), None)

    # 2. Newly downloaded & visually screened run-08-prep candidates
    dedup = json.loads((SHEETS8 / "dedup-candidates.json").read_bytes())
    specs = [
        ("healthy", HEALTHY_V2_ADMIT_INDICES, "VISUAL_REVIEW_FLOWER_TUBER_STRESSED_OR_UNCLEAR"),
        ("other", OTHER_V2_ADMIT_INDICES, "VISUAL_REVIEW_WRONG_TAXON_FRUIT_OR_NON_FOLIAGE"),
        ("late", LATE_V2_ADMIT_INDICES, "VISUAL_REVIEW_TOMATO_HOST_OR_NON_POTATO_FOLIAGE"),
    ]
    for grp_name, admit_set, excl_reason in specs:
        for idx, rec in enumerate(dedup[grp_name]):
            p = PREP8 / "photos" / f"{rec['sha256']}.jpg"
            if idx in admit_set:
                extra = {"group_basis": "INAT_OBSERVER_DATE_BLOCK"}
                if rec.get("license") == "CC-BY-NC":
                    extra["scope_note"] = "ACADEMIC_NON_COMMERCIAL_DEVELOPMENT_ONLY"
                try_admit(rec | extra, p.read_bytes(), None)
            else:
                try_admit(rec, None, excl_reason)

    folds["TRAIN"] = folds["TRAIN"] + additions
    verify_folds([*folds.values(), challenge])
    return folds, challenge, additions, ledger


def benchmark_cpu_inference(model: nn.Module, sample_tensors: torch.Tensor) -> dict:
    prev_threads = torch.get_num_threads()
    torch.set_num_threads(4)
    model.eval()
    times_ms = []
    with torch.inference_mode():
        # Warmup
        for i in range(min(5, len(sample_tensors))):
            _ = model(sample_tensors[i:i + 1])
        for i in range(min(40, len(sample_tensors))):
            t0 = time.perf_counter()
            _ = model(sample_tensors[i:i + 1])
            times_ms.append((time.perf_counter() - t0) * 1000.0)
    torch.set_num_threads(prev_threads)
    times_ms.sort()
    return {
        "threads": 4,
        "samples": len(times_ms),
        "median_ms": round(statistics.median(times_ms), 2),
        "p95_ms": round(times_ms[int(0.95 * (len(times_ms) - 1))], 2),
    }


def train_architecture(arch: str, ckpt_path: Path, expected_prefix: str,
                       train_rows: list, train_pils: list, train_targets: torch.Tensor,
                       cal_rows: list, cal_tensors: torch.Tensor,
                       val_rows: list, val_tensors: torch.Tensor,
                       f84_rows: list, f84_tensors: torch.Tensor,
                       aug_fn):
    model = build_backbone(arch, ckpt_path, expected_prefix, SEED)
    criterion = nn.CrossEntropyLoss(label_smoothing=LABEL_SMOOTHING)
    best, best_state, best_logits = None, None, None
    history = []

    optimizer = None
    scheduler = None
    for epoch in range(EPOCHS):
        t0 = time.monotonic()
        if epoch == 0:
            phase = "HEAD"
            optimizer = torch.optim.AdamW(configure_arch_phase(model, arch, "HEAD"))
            scheduler = None
        elif epoch == HEAD_EPOCHS:
            phase = "FINE_TUNE"
            optimizer = torch.optim.AdamW(configure_arch_phase(model, arch, "FINE_TUNE"))
            scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
                optimizer, T_max=EPOCHS - HEAD_EPOCHS, eta_min=1e-5
            )
        else:
            phase = "HEAD" if epoch < HEAD_EPOCHS else "FINE_TUNE"

        model.train()
        freeze_batch_norm(model)

        indices = sqrt_source_balanced_indices(train_rows, SEED + epoch * 31)
        rng = random.Random(SEED + 9000 + epoch)
        torch.manual_seed(SEED + 9000 + epoch)
        total_loss = 0.0
        for start in range(0, len(indices), BATCH_SIZE):
            batch_idx = indices[start:start + BATCH_SIZE]
            x = torch.stack([aug_fn(train_pils[i], rng) for i in batch_idx])
            y = train_targets[batch_idx]
            optimizer.zero_grad()
            logits = model(x)
            loss = criterion(logits, y)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            total_loss += float(loss.detach()) * len(batch_idx)

        if scheduler is not None:
            scheduler.step()

        cal_logits = score(model, cal_tensors)
        val_logits = score(model, val_tensors)
        temperature = choose_temperature(cal_rows, cal_logits)
        trial = max(
            (val_report(val_rows, val_logits, temperature, thr) for thr in THRESHOLDS),
            key=val_rank,
        )
        trial.update(
            epoch=epoch + 1,
            phase=phase,
            train_loss=round(total_loss / len(indices), 4),
            wall_seconds=round(time.monotonic() - t0, 2),
        )
        history.append(trial)
        by_c = trial["counts"]
        per_c = trial["per_class"]
        print(
            f"[{arch:18s}] ep={epoch+1:2d}/{EPOCHS} ({phase:9s}) loss={trial['train_loss']:.4f} "
            f"F1={trial['macro_f1']:.4f} recE={per_c[EARLY]['tp']}/{by_c[EARLY]['photos']} "
            f"recL={per_c[LATE]['tp']}/{by_c[LATE]['photos']} "
            f"fH={by_c[HEALTHY]['accepted']}/{by_c[HEALTHY]['photos']} "
            f"fO={by_c[OTHER]['accepted']}/{by_c[OTHER]['photos']} "
            f"t={trial['threshold']:.2f} ({trial['wall_seconds']}s)",
            flush=True,
        )
        if best is None or val_rank(trial) > val_rank(best):
            best = trial
            best_state = {k: v.detach().cpu().clone().contiguous() for k, v in model.state_dict().items()}
            best_logits = {"VAL_CAL": cal_logits, "VAL_DEC": val_logits}

    # Load best state to score Field84 (descriptive only) and measure 4-thread CPU latency
    model.load_state_dict(best_state)
    f84_logits = score(model, f84_tensors)
    latency = benchmark_cpu_inference(model, val_tensors)

    weights_path = DEST / f"{arch}.safetensors"
    save_file(best_state, str(weights_path))
    write_prediction_receipt(DEST / f"{arch}-val.json", val_rows, best_logits["VAL_DEC"], best["temperature"], best["threshold"])
    write_prediction_receipt(DEST / f"{arch}-field84.json", f84_rows, f84_logits, best["temperature"], best["threshold"])

    return {
        "architecture": arch,
        "weights_sha256": digest(weights_path),
        "selected": best,
        "epochs": history,
        "cpu_latency": latency,
        "field84_summary": val_report(f84_rows, f84_logits, best["temperature"], best["threshold"]),
    }


def write_comparison_report(manifest: dict, arch_results: dict):
    ref_recalls = [54 / 80, 56 / 76]  # run-05 proportional at 0.45
    arms = [("05-aspect", RUN05, "ASPECT_FIT_224_NEUTRAL_PAD-", [("ref_045", 0.45)])]
    for arch, _, _ in ARCHITECTURES:
        arms.append((f"08-{arch}", DEST, f"{arch}-", [("eval_045", 0.45)]))

    evidence, by_source = {}, []
    for arm, directory, prefix, extras in arms:
        panels = {p: json.loads((directory / f"{prefix}{p}.json").read_bytes()) for p in manifest}
        for p, data in panels.items():
            expected = [(r["sha256"], r["stratum_code"], r["split_group"]) for r in manifest[p]]
            if [(r["sha256"], r["truth"], r["split_group"]) for r in data["predictions"]] != expected:
                raise ValueError(f"Receipt mismatch for {arm}/{p}")
            for pred in data["predictions"]:
                if replay(pred, data["threshold"]) != (pred["abstention_cause"] or pred["visible"]):
                    raise ValueError(f"Replay mismatch for {arm}/{p}")

        val = panels["val"]
        curve = [(i / 20, metrics(matrix(val["predictions"], i / 20))) for i in range(5, 20)]
        constrained = choose(curve, ref_recalls)
        # Also find max-F1 threshold on VAL_DEC (purely on development VAL_DEC)
        best_f1_thr = max(curve, key=lambda x: (x[1]["f1_macro"], -x[1]["balanced_false"], x[0]))[0]

        policies = [("original", val["threshold"])]
        for lbl, t in extras:
            if not any(abs(existing_t - t) < 1e-9 for _, existing_t in policies):
                policies.append((lbl, t))
        if constrained is not None and not any(abs(existing_t - constrained) < 1e-9 for _, existing_t in policies):
            policies.append(("constrained", constrained))
        if not any(abs(existing_t - best_f1_thr) < 1e-9 for _, existing_t in policies):
            policies.append(("best_val_f1", best_f1_thr))

        arm_data = {
            "temperature": val["temperature"],
            "original_threshold": val["threshold"],
            "constrained_threshold": constrained,
            "best_val_f1_threshold": best_f1_thr,
            "curve_val": curve,
            "results": {},
            "receipt_sha256": {
                p: hashlib.sha256((directory / f"{prefix}{p}.json").read_bytes()).hexdigest()
                for p in panels
            },
        }
        for pol, thr in policies:
            res = {}
            for panel, receipt in panels.items():
                preds = receipt["predictions"]
                res[panel] = metrics(matrix(preds, thr))
                groups = defaultdict(list)
                for row, dec in zip(manifest[panel], preds):
                    groups[(row["source"], dec["truth"])].append(dec)
                for (source, truth), items in sorted(groups.items()):
                    row = matrix(items, thr)[truth]
                    by_source.append([
                        arm, pol, thr, panel, source, truth,
                        len(items), len({i["split_group"] for i in items}),
                        *[row[k] for k in OUTPUTS],
                    ])
            arm_data["results"][pol] = res
        evidence[arm] = arm_data

    write(DEST / "policy-comparison.json", evidence)
    csv_path = Path("docs/evidence/INCREMENTO-4-V1.5.0-RUN08-POR-FUENTE.csv")
    with csv_path.open("w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow([
            "modelo", "politica", "umbral", "panel", "fuente", "etiqueta", "fotos", "bloques",
            "publica_temprano", "publica_tardio", "abstencion_clase_rechazo", "abstencion_confianza",
        ])
        w.writerows(by_source)

    print("\n================ RUN-08 SUMMARY ================", flush=True)
    for arm, ad in evidence.items():
        print(f"*** {arm} (temp={ad['temperature']}, orig={ad['original_threshold']}, constr={ad['constrained_threshold']}, maxF1={ad['best_val_f1_threshold']}) ***")
        for pol, res in ad["results"].items():
            for panel in ("val", "field84"):
                m = res[panel]
                mat = m["matrix"]
                print(
                    f"  {pol:11s} | {panel:7s} | F1={m['f1_macro']:.4f} | "
                    f"recE={mat[EARLY][0]}/{sum(mat[EARLY])} ({m['recall'][0]:.3f}) | "
                    f"recL={mat[LATE][1]}/{sum(mat[LATE])} ({m['recall'][1]:.3f}) | "
                    f"cov={m['coverage'][0]}/{m['coverage'][1]} | "
                    f"selErr={m['selective_errors'][0]}/{m['selective_errors'][1]} | "
                    f"fH={m['false_healthy']}/{sum(mat[HEALTHY])} | "
                    f"fO={m['false_other']}/{sum(mat[OTHER])} | abs={m['abstentions']}"
                )


def run():
    if DEST.exists():
        raise FileExistsError(f"Output directory already exists: {DEST}")
    DEST.mkdir(mode=0o700)
    local_photos = DEST / "photos"
    local_photos.mkdir(mode=0o700)

    folds, challenge, additions, ledger = build_run08_dataset(local_photos)
    write(DEST / "admission.json", ledger)
    for split, rows in folds.items():
        write(DEST / f"{split}.json", rows)

    print("Run-08 TRAIN additions:", Counter((r["stratum_code"], r["source"]) for r in additions), flush=True)
    print("Run-08 TRAIN total:", len(folds["TRAIN"]), Counter(r["stratum_code"] for r in folds["TRAIN"]), flush=True)
    print("Run-08 TRAIN blocks:", {
        c: len({r["split_group"] for r in folds["TRAIN"] if r["stratum_code"] == c})
        for c in TECHNICAL_CLASSES
    }, flush=True)

    write(DEST / "plan.json", {
        "seed": SEED,
        "epochs": EPOCHS,
        "head_epochs": HEAD_EPOCHS,
        "exposures_per_class": EXPOSURES_PER_CLASS,
        "label_smoothing": LABEL_SMOOTHING,
        "recipe_eval": ASPECT_FIT,
        "train_augment": "50% RandomResizedCrop(0.55..1.0) / 50% AspectFit+Jitter, HFlip/VFlip/Rot20/ColorJitter/RandomErasing",
        "sampler": "sqrt(n_source) balanced + block balanced + 4x max cap",
        "architectures": [a for a, _, _ in ARCHITECTURES],
        "folds": {s: digest(DEST / f"{s}.json") for s in folds},
        "field84": digest(ROOT / CHALLENGE),
        "reference_run05_results_sha256": digest(RUN05 / "results.json"),
        "g2_credit": False,
        "production_authorized": False,
    })

    # Pre-load TRAIN PIL images (capped at 384px max side for fast CPU augmentations) and deterministic VAL tensors
    print("Loading images into RAM...", flush=True)
    train_pils = []
    for row in folds["TRAIN"]:
        p = resolve_any_photo(row, local_photos)
        rgb, _ = decode_image_to_rgb(p.read_bytes(), SPEC)
        rgb.thumbnail((384, 384), Image.Resampling.BILINEAR)
        train_pils.append(rgb)
    train_targets = torch.tensor([TECHNICAL_CLASSES.index(r["stratum_code"]) for r in folds["TRAIN"]])

    def load_val_tensors(rows):
        return torch.stack([
            field_tensor(resolve_any_photo(r, local_photos).read_bytes(), "VAL", ASPECT_FIT)
            for r in rows
        ])

    cal_tensors = load_val_tensors(folds["VAL_CAL"])
    val_tensors = load_val_tensors(folds["VAL_DEC"])
    f84_tensors = load_val_tensors(challenge)
    aug_fn = build_train_augment()

    arch_results = {}
    for arch, ckpt_name, prefix in ARCHITECTURES:
        print(f"\n=== Training {arch} ===", flush=True)
        arch_results[arch] = train_architecture(
            arch, ROOT / "base" / ckpt_name, prefix,
            folds["TRAIN"], train_pils, train_targets,
            folds["VAL_CAL"], cal_tensors,
            folds["VAL_DEC"], val_tensors,
            challenge, f84_tensors,
            aug_fn,
        )

    winner = max(arch_results, key=lambda a: val_rank(arch_results[a]["selected"]))
    write(DEST / "results.json", {
        "winner_development": winner,
        "architectures": arch_results,
        "g2_credit": False,
        "production_authorized": False,
    })
    print(f"\nDevelopment winner on VAL_DEC: {winner}", flush=True)
    write_comparison_report({"val": folds["VAL_DEC"], "field84": challenge}, arch_results)


if __name__ == "__main__":
    torch.set_num_threads(8)
    run()
