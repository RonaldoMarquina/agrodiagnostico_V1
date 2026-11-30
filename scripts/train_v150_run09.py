"""Run-09: Targeted late-blight field expansion + diseased other-crop hard negatives + EfficientNet-B0/B2 with EMA."""
from collections import Counter, defaultdict
import copy
import csv
import hashlib
import json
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
    ASPECT_FIT, SEED, SPEC, THRESHOLDS,
    decode_image_to_rgb, field_tensor, score, val_rank, val_report, write_prediction_receipt,
)
from train_v150_run08 import (
    CHALLENGE, REF_RUN05_RESULTS_SHA256, RUN05, benchmark_cpu_inference,
    freeze_batch_norm, resolve_any_photo, sqrt_source_balanced_indices,
)

DEST = ROOT / "run-09"
PREP9 = ROOT / "run-09-prep"
SHEETS9 = PREP9 / "sheets"
RUN08 = ROOT / "run-08"

# Visually screened indices on run-09-prep/sheets/late-*.jpg (confirmed potato foliage + Phytophthora infestans):
LATE_R09_ADMIT_INDICES = {8, 23, 45, 46, 47, 48, 49, 50}

# Visually screened indices on run-09-prep/sheets/other-*.jpg (clean foliage of bean, diseased tomato/bean/maize):
OTHER_R09_ADMIT_INDICES = {
    # other-1.jpg: common bean foliage (9) + Septoria tomato leaf spot (9)
    1, 6, 8, 11, 14, 15, 16, 21, 23,
    26, 27, 28, 29, 31, 32, 33, 34, 35,
    # other-2.jpg: Septoria tomato leaf spot (22, excl #44 microscope) + Bean rust foliage (8, excl #63 spores, #64/#69 pods)
    36, 37, 38, 39, 40, 41, 42, 43, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59,
    61, 62, 65, 66, 67, 68, 70, 71,
    # other-3.jpg: Bean rust foliage (13, excl #77 spores) + Maize rust foliage (21)
    72, 73, 74, 75, 76, 78, 79, 80, 81, 82, 83, 84, 85,
    86, 87, 88, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107,
    # other-4.jpg: Maize rust (1, excl #108 bark/#109 microscope) + Northern corn leaf blight (18, excl #116/#122 horizon)
    110, 111, 112, 113, 114, 115, 117, 118, 119, 120, 121, 123, 124, 125, 126, 127, 128, 129, 130,
}

ARCHITECTURES = [
    ("efficientnet_b0", "efficientnet_b0_rwightman-7f5810bc.pth", "7f5810bc"),
    ("efficientnet_b2", "efficientnet_b2_rwightman-c35c1473.pth", "c35c1473"),
]

EPOCHS = 14
HEAD_EPOCHS = 3
EXPOSURES_PER_CLASS = 260  # 1040 exposures / epoch across 4 classes
BATCH_SIZE = 32
LABEL_SMOOTHING = 0.06
CLASS_WEIGHTS = (1.05, 1.35, 1.00, 1.05)  # Targeted boost for POTATO_LATE_BLIGHT recall & OTHER_CROP precision
EMA_DECAY = 0.94


def resolve_r09_photo(row: dict, local_photos: Path) -> Path:
    for folder in (local_photos, PREP9 / "photos", RUN08 / "photos"):
        for ext in (".png", ".jpg"):
            cand = folder / f"{row['sha256']}{ext}"
            if cand.is_file():
                return cand
    return resolve_any_photo(row, RUN08 / "photos")


def build_effnet(arch: str, ckpt_path: Path, expected_prefix: str, seed: int) -> nn.Module:
    actual = digest(ckpt_path)
    if not actual.startswith(expected_prefix):
        raise ValueError(f"Checkpoint mismatch for {arch}: {actual}")
    state = torch.load(ckpt_path, map_location="cpu", weights_only=True)
    if arch == "efficientnet_b0":
        model = models.efficientnet_b0(weights=None)
    elif arch == "efficientnet_b2":
        model = models.efficientnet_b2(weights=None)
    else:
        raise ValueError(arch)
    model.load_state_dict(state, strict=True)
    torch.manual_seed(seed)
    model.classifier[-1] = nn.Linear(model.classifier[-1].in_features, len(TECHNICAL_CLASSES))
    return model.cpu()


def configure_effnet_phase(model: nn.Module, phase: str) -> list[dict]:
    for p in model.parameters():
        p.requires_grad = False
    for p in model.classifier.parameters():
        p.requires_grad = True
    if phase == "HEAD":
        freeze_batch_norm(model)
        return [{"params": list(model.classifier.parameters()), "lr": 1.5e-3, "weight_decay": 1e-4}]
    backbone_params = []
    for mod in list(model.features.children())[4:]:
        for p in mod.parameters():
            p.requires_grad = True
            backbone_params.append(p)
    freeze_batch_norm(model)
    backbone_params = [p for p in backbone_params if p.requires_grad]
    head_params = [p for p in model.classifier.parameters() if p.requires_grad]
    return [
        {"params": backbone_params, "lr": 1.2e-4, "weight_decay": 1e-2},
        {"params": head_params, "lr": 4.0e-4, "weight_decay": 1e-2},
    ]


def build_r09_augment():
    fill_rgb = [round(255 * c) for c in SPEC.mean]
    crop_tf = T.RandomResizedCrop(
        (SPEC.width, SPEC.height), scale=(0.55, 1.0), ratio=(0.75, 1.33), antialias=True
    )
    color_tf = T.ColorJitter(brightness=0.30, contrast=0.30, saturation=0.25, hue=0.04)
    rot_tf = T.RandomRotation(degrees=22, fill=fill_rgb)
    hflip = T.RandomHorizontalFlip(p=0.5)
    vflip = T.RandomVerticalFlip(p=0.3)
    erase = T.RandomErasing(p=0.20, scale=(0.02, 0.10), value=0.0)
    mean = torch.tensor(SPEC.mean).view(3, 1, 1)
    std = torch.tensor(SPEC.std).view(3, 1, 1)
    # Neutral/soil/dark-foliage canvas palette for zoom-out field framing simulation
    soil_fills = [(124, 116, 104), (92, 82, 68), (110, 98, 82), (76, 86, 62)]

    def transform_pil(img: Image.Image, rng: random.Random) -> torch.Tensor:
        u = rng.random()
        if u < 0.45:
            aug = crop_tf(img)
        elif u < 0.70:
            # Zoom-out framing simulation (places leaf/plant at 58%..88% scale on muted soil/neutral canvas)
            scale = rng.uniform(0.58, 0.88)
            box = (max(64, int(SPEC.width * scale)), max(64, int(SPEC.height * scale)))
            scaled = ImageOps.contain(img, box, Image.Resampling.BILINEAR)
            bg_col = rng.choice(soil_fills)
            canvas = Image.new("RGB", (SPEC.width, SPEC.height), bg_col)
            dx = rng.randint(0, max(0, SPEC.width - scaled.width))
            dy = rng.randint(0, max(0, SPEC.height - scaled.height))
            canvas.paste(scaled, (dx, dy))
            aug = canvas
        else:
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


def build_run09_dataset(local_photos: Path):
    if digest(RUN05 / "results.json") != REF_RUN05_RESULTS_SHA256:
        raise ValueError("Historical run-05 results.json changed")

    folds = {
        "TRAIN": read("run-08/TRAIN.json"),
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

    dedup = json.loads((SHEETS9 / "dedup-run09.json").read_bytes())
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

    for grp_name, admit_set, excl_reason in [
        ("late", LATE_R09_ADMIT_INDICES, "VISUAL_REVIEW_NON_POTATO_DRAWING_TUBER_OR_TOMATO"),
        ("other", OTHER_R09_ADMIT_INDICES, "VISUAL_REVIEW_MICROSCOPY_POD_HORIZON_OR_UNCLEAR"),
    ]:
        for idx, rec in enumerate(dedup[grp_name]):
            p = PREP9 / "photos" / f"{rec['sha256']}.jpg"
            if idx in admit_set:
                extra = {"group_basis": "INAT_OR_COMMONS_AUTHOR_DATE_BLOCK"}
                if "NC" in (rec.get("license") or "").upper():
                    extra["scope_note"] = "ACADEMIC_NON_COMMERCIAL_DEVELOPMENT_ONLY"
                try_admit(rec | extra, p.read_bytes(), None)
            else:
                try_admit(rec, None, excl_reason)

    folds["TRAIN"] = folds["TRAIN"] + additions
    verify_folds([*folds.values(), challenge])
    return folds, challenge, additions, ledger


def update_ema(ema_state: dict, model: nn.Module, decay: float):
    with torch.no_grad():
        for k, v in model.state_dict().items():
            if v.is_floating_point():
                ema_state[k].mul_(decay).add_(v.detach(), alpha=1.0 - decay)
            else:
                ema_state[k].copy_(v.detach())


def train_effnet(arch: str, ckpt_path: Path, expected_prefix: str,
                 train_rows: list, train_pils: list, train_targets: torch.Tensor,
                 cal_rows: list, cal_tensors: torch.Tensor,
                 val_rows: list, val_tensors: torch.Tensor,
                 f84_rows: list, f84_tensors: torch.Tensor,
                 aug_fn):
    model = build_effnet(arch, ckpt_path, expected_prefix, SEED)
    criterion = nn.CrossEntropyLoss(
        weight=torch.tensor(CLASS_WEIGHTS, dtype=torch.float32),
        label_smoothing=LABEL_SMOOTHING,
    )
    best, best_state, best_logits, best_tag = None, None, None, "raw"
    history = []
    ema_state = None
    optimizer = None
    scheduler = None

    for epoch in range(EPOCHS):
        t0 = time.monotonic()
        if epoch == 0:
            phase = "HEAD"
            optimizer = torch.optim.AdamW(configure_effnet_phase(model, "HEAD"))
            scheduler = None
        elif epoch == HEAD_EPOCHS:
            phase = "FINE_TUNE"
            optimizer = torch.optim.AdamW(configure_effnet_phase(model, "FINE_TUNE"))
            scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
                optimizer, T_max=EPOCHS - HEAD_EPOCHS, eta_min=1e-5
            )
            ema_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
        else:
            phase = "HEAD" if epoch < HEAD_EPOCHS else "FINE_TUNE"

        model.train()
        freeze_batch_norm(model)

        indices = sqrt_source_balanced_indices(train_rows, SEED + 700 + epoch * 37, per_class=EXPOSURES_PER_CLASS)
        rng = random.Random(SEED + 15000 + epoch)
        torch.manual_seed(SEED + 15000 + epoch)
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
            if ema_state is not None:
                update_ema(ema_state, model, EMA_DECAY)
            total_loss += float(loss.detach()) * len(batch_idx)

        if scheduler is not None:
            scheduler.step()

        # Evaluate raw model (and EMA model during fine-tuning) strictly on VAL_CAL / VAL_DEC
        candidates = [("raw", {k: v.detach().cpu().clone().contiguous() for k, v in model.state_dict().items()})]
        if ema_state is not None:
            candidates.append(("ema", {k: v.detach().cpu().clone().contiguous() for k, v in ema_state.items()}))

        saved_raw = candidates[0][1]
        for tag, st in candidates:
            model.load_state_dict(st)
            cal_logits = score(model, cal_tensors)
            val_logits = score(model, val_tensors)
            temperature = choose_temperature(cal_rows, cal_logits)
            trial = max(
                (val_report(val_rows, val_logits, temperature, thr) for thr in THRESHOLDS),
                key=val_rank,
            )
            trial.update(
                epoch=epoch + 1,
                variant=tag,
                phase=phase,
                train_loss=round(total_loss / len(indices), 4),
                wall_seconds=round(time.monotonic() - t0, 2),
            )
            history.append(trial)
            by_c, per_c = trial["counts"], trial["per_class"]
            print(
                f"[{arch:15s}|{tag}] ep={epoch+1:2d}/{EPOCHS} ({phase:9s}) loss={trial['train_loss']:.4f} "
                f"F1={trial['macro_f1']:.4f} recE={per_c[EARLY]['tp']}/{by_c[EARLY]['photos']} "
                f"recL={per_c[LATE]['tp']}/{by_c[LATE]['photos']} "
                f"fH={by_c[HEALTHY]['accepted']}/{by_c[HEALTHY]['photos']} "
                f"fO={by_c[OTHER]['accepted']}/{by_c[OTHER]['photos']} "
                f"ece={trial['ece_four_class']:.3f} t={trial['threshold']:.2f} ({trial['wall_seconds']}s)",
                flush=True,
            )
            if best is None or val_rank(trial) > val_rank(best):
                best = trial
                best_state = st
                best_logits = {"VAL_CAL": cal_logits, "VAL_DEC": val_logits}
                best_tag = tag
        model.load_state_dict(saved_raw)

    model.load_state_dict(best_state)
    f84_logits = score(model, f84_tensors)
    latency = benchmark_cpu_inference(model, val_tensors)

    weights_path = DEST / f"{arch}.safetensors"
    save_file(best_state, str(weights_path))
    write_prediction_receipt(DEST / f"{arch}-val.json", val_rows, best_logits["VAL_DEC"], best["temperature"], best["threshold"])
    write_prediction_receipt(DEST / f"{arch}-field84.json", f84_rows, f84_logits, best["temperature"], best["threshold"])

    return {
        "architecture": arch,
        "selected_variant": best_tag,
        "weights_sha256": digest(weights_path),
        "selected": best,
        "epochs": history,
        "cpu_latency": latency,
        "field84_summary": val_report(f84_rows, f84_logits, best["temperature"], best["threshold"]),
    }


def write_comparison(manifest: dict):
    arms = [
        ("05-aspect", RUN05, "ASPECT_FIT_224_NEUTRAL_PAD-", [("ref_045", 0.45)]),
        ("08-efficientnet_b0", RUN08, "efficientnet_b0-", [("eval_045", 0.45)]),
        ("09-efficientnet_b0", DEST, "efficientnet_b0-", [("eval_045", 0.45)]),
        ("09-efficientnet_b2", DEST, "efficientnet_b2-", [("eval_045", 0.45)]),
    ]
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
        best_f1_thr = max(curve, key=lambda x: (x[1]["f1_macro"], -x[1]["balanced_false"], x[0]))[0]
        policies = [("original", val["threshold"])]
        for lbl, t in extras:
            if not any(abs(et - t) < 1e-9 for _, et in policies):
                policies.append((lbl, t))
        if not any(abs(et - best_f1_thr) < 1e-9 for _, et in policies):
            policies.append(("best_val_f1", best_f1_thr))

        arm_data = {
            "temperature": val["temperature"],
            "original_threshold": val["threshold"],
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
    csv_path = Path("docs/evidence/INCREMENTO-4-V1.5.0-RUN09-POR-FUENTE.csv")
    with csv_path.open("w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow([
            "modelo", "politica", "umbral", "panel", "fuente", "etiqueta", "fotos", "bloques",
            "publica_temprano", "publica_tardio", "abstencion_clase_rechazo", "abstencion_confianza",
        ])
        w.writerows(by_source)

    print("\n================ RUN-09 SUMMARY ================", flush=True)
    for arm, ad in evidence.items():
        print(f"*** {arm} (temp={ad['temperature']}, orig={ad['original_threshold']}, maxF1={ad['best_val_f1_threshold']}) ***")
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

    folds, challenge, additions, ledger = build_run09_dataset(local_photos)
    write(DEST / "admission.json", ledger)
    for split, rows in folds.items():
        write(DEST / f"{split}.json", rows)

    print("Run-09 TRAIN additions:", Counter((r["stratum_code"], r["source"]) for r in additions), flush=True)
    print("Run-09 TRAIN total:", len(folds["TRAIN"]), Counter(r["stratum_code"] for r in folds["TRAIN"]), flush=True)
    print("Run-09 TRAIN blocks:", {
        c: len({r["split_group"] for r in folds["TRAIN"] if r["stratum_code"] == c})
        for c in TECHNICAL_CLASSES
    }, flush=True)

    write(DEST / "plan.json", {
        "seed": SEED,
        "epochs": EPOCHS,
        "head_epochs": HEAD_EPOCHS,
        "exposures_per_class": EXPOSURES_PER_CLASS,
        "class_weights": list(CLASS_WEIGHTS),
        "label_smoothing": LABEL_SMOOTHING,
        "ema_decay": EMA_DECAY,
        "recipe_eval": ASPECT_FIT,
        "train_augment": "45% RandomResizedCrop / 25% ZoomOut soil-neutral canvas / 30% AspectFit + HFlip/VFlip/Rot22/ColorJitter/RandomErasing",
        "architectures": [a for a, _, _ in ARCHITECTURES],
        "folds": {s: digest(DEST / f"{s}.json") for s in folds},
        "field84": digest(ROOT / CHALLENGE),
        "reference_run05_results_sha256": digest(RUN05 / "results.json"),
        "g2_credit": False,
        "production_authorized": False,
    })

    print("Loading images into RAM...", flush=True)
    train_pils = []
    for row in folds["TRAIN"]:
        p = resolve_r09_photo(row, local_photos)
        rgb, _ = decode_image_to_rgb(p.read_bytes(), SPEC)
        rgb.thumbnail((384, 384), Image.Resampling.BILINEAR)
        train_pils.append(rgb)
    train_targets = torch.tensor([TECHNICAL_CLASSES.index(r["stratum_code"]) for r in folds["TRAIN"]])

    def load_val(rows):
        return torch.stack([
            field_tensor(resolve_r09_photo(r, local_photos).read_bytes(), "VAL", ASPECT_FIT)
            for r in rows
        ])

    cal_tensors = load_val(folds["VAL_CAL"])
    val_tensors = load_val(folds["VAL_DEC"])
    f84_tensors = load_val(challenge)
    aug_fn = build_r09_augment()

    arch_results = {}
    for arch, ckpt_name, prefix in ARCHITECTURES:
        print(f"\n=== Training {arch} ===", flush=True)
        arch_results[arch] = train_effnet(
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
    print(f"\nRun-09 development winner on VAL_DEC: {winner}", flush=True)
    write_comparison({"val": folds["VAL_DEC"], "field84": challenge})


if __name__ == "__main__":
    torch.set_num_threads(8)
    run()
