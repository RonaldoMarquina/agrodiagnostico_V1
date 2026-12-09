"""Run-14: Real-field potato & outdoor negative expansion + deeper layerwise fine-tuning +
Mixup-lite calibration + honest temperature guard (T >= 0.75) + 5-way EfficientNet-B0 Model Soup.

Strictly preserves VAL_CAL (212), VAL_DEC (287), Campo 84 (84), run-05, and Lemberge byte-for-byte.
"""

from __future__ import annotations

from collections import Counter
import hashlib
import itertools
import json
import math
from pathlib import Path
import random
import time

from PIL import Image, ImageFilter, ImageOps
from safetensors.torch import load_file, save_file
import torch
from torch import nn
from torch.nn import functional as F
from torchvision import models
from torchvision.transforms import v2 as T
from torchvision.transforms.functional import pil_to_tensor

from agro_ml.v141_training import TECHNICAL_CLASSES, probabilities
from audit_v150_cajamarca_errors import ROOT, digest, read, write
from compare_v150_rejection import verify_folds
from compare_v150_run07 import framing_metrics
from evaluate_v150_cajamarca import dhash
from run_v150_field_experiment import (
    ASPECT_FIT, SPEC, THRESHOLDS, decode_image_to_rgb, field_tensor,
    score, val_rank, val_report, write_prediction_receipt,
)
from train_v150_run08 import (
    CHALLENGE, REF_RUN05_RESULTS_SHA256, RUN05, benchmark_cpu_inference,
    freeze_batch_norm, sqrt_source_balanced_indices,
)
from train_v150_run09 import BATCH_SIZE, HEAD_EPOCHS, build_effnet, update_ema
from train_v150_run11 import blend_states
from train_v150_run13 import resolve_r13_photo

REPO_ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "run-14"
R12_DIR = ROOT / "run-12"
R13_DIR = ROOT / "run-13"
EXT_MOB = ROOT / "external-v150-mobile"
HIST_V143_R3 = REPO_ROOT / ".local/ml-v1.4.3-external-admitted-r3"

EPOCHS_R14 = 15
EXPOSURES_PER_CLASS_R14 = 340  # 1,360 balanced exposures / epoch across 4 classes
LABEL_SMOOTHING_R14 = 0.04
EMA_DECAY_R14 = 0.94

# Prevent pathological T=0.5 logit-doubling caused by easy zenodo.8286529 dominance in VAL_CAL
HONEST_TEMPERATURES = (0.75, 0.85, 1.0, 1.15, 1.30, 1.50, 2.0)

ARMS_R14 = [
    # (name, seed, class_weights [EARLY, LATE, HEALTHY, OTHER], mixup_prob)
    ("effb0_r14_balanced", 1541, (1.20, 1.26, 1.04, 1.22), 0.25),
    ("effb0_r14_late_field", 1542, (1.18, 1.34, 1.05, 1.20), 0.20),
    ("effb0_r14_strict_neg", 1543, (1.20, 1.25, 1.10, 1.34), 0.30),
]


def choose_honest_temperature(rows, logits) -> float:
    def nll(temp: float) -> float:
        return -sum(
            math.log(max(1e-12, probabilities(values, temp)[TECHNICAL_CLASSES.index(row["stratum_code"])]))
            for row, values in zip(rows, logits)
        ) / len(rows)

    return min(HONEST_TEMPERATURES, key=nll)


def resolve_r14_photo(row: dict, local_photos: Path) -> Path:
    for ext in (".jpg", ".png"):
        cand = local_photos / f"{row['sha256']}{ext}"
        if cand.is_file():
            return cand
    return resolve_r13_photo(row, R13_DIR / "photos")


def _has_artificial_border(rgb: Image.Image, source_id: str) -> str | None:
    t = pil_to_tensor(rgb).float()
    _, h, w = t.shape
    sh = max(8, h // 10)
    sw = max(8, w // 10)
    border = torch.cat([
        t[:, :sh, :].reshape(3, -1),
        t[:, -sh:, :].reshape(3, -1),
        t[:, :, :sw].reshape(3, -1),
        t[:, :, -sw:].reshape(3, -1),
    ], dim=1)

    if source_id == "pldd-up":
        top_blk = float((t[:, :max(8, h // 12), :].mean(dim=0) < 14).float().mean())
        bot_blk = float((t[:, -max(8, h // 12):, :].mean(dim=0) < 14).float().mean())
        left_blk = float((t[:, :, :max(8, w // 12)].mean(dim=0) < 14).float().mean())
        right_blk = float((t[:, :, -max(8, w // 12):].mean(dim=0) < 14).float().mean())
        if max(top_blk, bot_blk, left_blk, right_blk) > 0.40:
            return "BLACK_SCREENSHOT_LETTERBOX"
        white_paper = float(
            ((border.min(dim=0).values > 172) & ((border.max(dim=0).values - border.min(dim=0).values) < 26))
            .float()
            .mean()
        )
        if white_paper > 0.32:
            return "WHITE_PAPER_STUDIO_BACKDROP"
    elif source_id == "cornleaf-manabi":
        blue_bg = float(
            ((border[2] > 130) & (border[2] - border[0] > 48) & (border[2] - border[1] > 22))
            .float()
            .mean()
        )
        if blue_bg > 0.06:
            return "BLUE_CARDBOARD_STUDIO_BACKDROP"
    return None


def build_run14_dataset(local_photos: Path):
    if digest(RUN05 / "results.json") != REF_RUN05_RESULTS_SHA256:
        raise ValueError("Historical run-05 results.json changed")

    folds = {
        "TRAIN": read("run-13/TRAIN.json"),
        "VAL_CAL": read("run-05-heldout/VAL_CAL.json"),
        "VAL_DEC": read("run-05-heldout/VAL_DEC.json"),
    }
    challenge = read(CHALLENGE)

    controls = [r for rows in folds.values() for r in rows] + challenge
    known_shas = {r["sha256"] for r in controls}
    known_dh = [int(r["dhash"], 16) for r in controls if r.get("dhash")]
    val_groups = {r["split_group"] for r in folds["VAL_CAL"] + folds["VAL_DEC"] + challenge}

    lemberge_shas = set()
    for name in ("Alternaria_2019-manifest.json", "Alternaria_2022-manifest.json"):
        p = ROOT / "reserve-lemberge" / name
        if p.is_file():
            data = json.loads(p.read_bytes())
            rows_l = data if isinstance(data, list) else data.get("rows", [])
            lemberge_shas.update(r["sha256"] for r in rows_l if "sha256" in r)

    additions, ledger = [], []

    def try_admit(rec: dict, raw_bytes: bytes | None, pre_reason: str | None, filter_src: str | None = None):
        nonlocal additions, ledger
        row = dict(rec)
        reason = pre_reason
        if reason is None and raw_bytes is not None:
            actual = hashlib.sha256(raw_bytes).hexdigest()
            row["sha256"] = actual
            try:
                rgb, pf = decode_image_to_rgb(raw_bytes, SPEC)
            except Exception as exc:
                reason = f"DECODE_OR_LIMIT:{exc}"
            else:
                if filter_src is not None:
                    reason = _has_artificial_border(rgb, filter_src)
                if reason is None:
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
                        row |= {
                            "dhash": dh,
                            "split": "TRAIN",
                            "width": rgb.width,
                            "height": rgb.height,
                            "format": pf.format,
                            "framing_metrics": framing_metrics(rgb),
                        }
                        known_shas.add(actual)
                        known_dh.append(dh_int)
                        additions.append(row)
        ledger.append(row | {
            "admission": "ADMITTED_DEVELOPMENT_TRAIN" if reason is None else "EXCLUDED",
            "reason": reason or "VERIFIED_RIGHTS_LABELS_VISUAL_AND_ISOLATION",
        })

    # 1. Observed external-v150-mobile (10.5281/zenodo.17553016 potato field + remaining zenodo.21893516 pineapple)
    mob_audit = json.loads((EXT_MOB / "preflight-audit.json").read_text())
    for r in mob_audit:
        is_pass = r.get("preflight_status") == "PREFLIGHT_PASS"
        member = r["archive_member"]
        if r["source"] == "10.5281/zenodo.17553016":
            sg = f"z17553016_r14:{r['stratum_code']}:{r.get('exif_day') or 'no_date'}:{Path(member).stem}"
            gb = "MOBILE_FIELD_POTATO_UNIQUE_CAPTURE_DEDUPED_BY_DHASH"
            url = "https://doi.org/10.5281/zenodo.17553016"
            attr = "Zenodo 17553016 Potato Leaf Disease Mobile Field Dataset (CC BY 4.0)"
        else:
            sg = r.get("split_group") or f"z21893516_r14:{r['source_label']}:{Path(member).stem}"
            gb = r.get("group_basis") or "PINEAPPLE_SPECIMEN_ID"
            url = "https://doi.org/10.5281/zenodo.21893516"
            attr = "Zenodo 21893516 Pineapple Field Dataset (CC BY 4.0)"
        rec = {
            "image_id": f"{r['source']}:{member}",
            "source": r["source"],
            "source_path": member,
            "stratum_code": r["stratum_code"],
            "source_label": r["source_label"],
            "license": "CC-BY-4.0",
            "license_evidence_url": "https://creativecommons.org/licenses/by/4.0/",
            "url": url,
            "attribution": attr,
            "split_group": sg,
            "group_basis": gb,
            "admission_basis": "OBSERVED_EXTERNAL_MOBILE_ADMITTED_TO_TRAIN_RUN14",
        }
        if is_pass:
            raw = (EXT_MOB / r["local_relpath"]).read_bytes()
            try_admit(rec, raw, None)
        else:
            try_admit(rec, None, r.get("exclude_reason") or "PREFLIGHT_EXCLUDED")

    # 2. Historical closed v1.4.3 external-admitted-r3 (natural field photos only from pldd-up & cornleaf-manabi)
    if (HIST_V143_R3 / "manifest.jsonl").is_file():
        for r in [json.loads(l) for l in (HIST_V143_R3 / "manifest.jsonl").read_text().splitlines() if l.strip()]:
            sid = r["source_id"]
            doi = "10.17632/3j4nfkvp2n.1" if sid == "pldd-up" else "10.17632/w56xxnykcc.1"
            sg = f"{sid}_r14:{r['visual_group']}"
            rec = {
                "image_id": f"{doi}:{r['original_source_path']}",
                "source": doi,
                "source_path": r["original_source_path"],
                "stratum_code": r["stratum_code"],
                "source_label": r["source_label"],
                "license": "CC-BY-4.0",
                "license_evidence_url": r["license_evidence_url"],
                "url": r["source_url"],
                "attribution": f"Mendeley Data {doi} (CC BY 4.0)",
                "split_group": sg,
                "group_basis": "VISUAL_HASH_CLUSTER_ISOLATED",
                "admission_basis": "HISTORICAL_V143_NATURAL_FIELD_ADMITTED_TO_TRAIN_RUN14",
            }
            img_path = HIST_V143_R3 / "images" / r["source_path"]
            try_admit(rec, img_path.read_bytes(), None, filter_src=sid)

    folds["TRAIN"] = folds["TRAIN"] + additions
    verify_folds([*folds.values(), challenge])
    return folds, challenge, additions, ledger


def configure_effnet_r14_phase(model: nn.Module, phase: str) -> list[dict]:
    for p in model.parameters():
        p.requires_grad = False
    for p in model.classifier.parameters():
        p.requires_grad = True
    if phase == "HEAD":
        freeze_batch_norm(model)
        return [{"params": list(model.classifier.parameters()), "lr": 1.5e-3, "weight_decay": 1e-4}]

    children = list(model.features.children())
    mid_params, deep_params = [], []
    for mod in children[2:4]:
        for p in mod.parameters():
            p.requires_grad = True
            mid_params.append(p)
    for mod in children[4:]:
        for p in mod.parameters():
            p.requires_grad = True
            deep_params.append(p)

    freeze_batch_norm(model)
    mid_params = [p for p in mid_params if p.requires_grad]
    deep_params = [p for p in deep_params if p.requires_grad]
    head_params = [p for p in model.classifier.parameters() if p.requires_grad]
    return [
        {"params": mid_params, "lr": 4.5e-5, "weight_decay": 1e-2},
        {"params": deep_params, "lr": 1.25e-4, "weight_decay": 1e-2},
        {"params": head_params, "lr": 3.8e-4, "weight_decay": 1e-2},
    ]


def build_r14_augment():
    fill_rgb = [round(255 * c) for c in SPEC.mean]
    crop_tf = T.RandomResizedCrop(
        (SPEC.width, SPEC.height), scale=(0.50, 1.0), ratio=(0.75, 1.33), antialias=True
    )
    color_tf = T.ColorJitter(brightness=0.32, contrast=0.32, saturation=0.28, hue=0.04)
    rot_tf = T.RandomRotation(degrees=24, fill=fill_rgb)
    hflip = T.RandomHorizontalFlip(p=0.5)
    vflip = T.RandomVerticalFlip(p=0.3)
    erase = T.RandomErasing(p=0.20, scale=(0.02, 0.10), value=0.0)
    mean = torch.tensor(SPEC.mean).view(3, 1, 1)
    std = torch.tensor(SPEC.std).view(3, 1, 1)
    field_canvases = [
        (124, 116, 104),  # neutral loam
        (88, 76, 64),     # dark wet soil
        (114, 96, 78),    # dry Andean soil
        (72, 86, 60),     # muted background foliage
        (58, 52, 46),     # deep shadow soil
    ]

    def transform_pil(img: Image.Image, rng: random.Random) -> torch.Tensor:
        u = rng.random()
        if u < 0.42:
            aug = crop_tf(img)
        elif u < 0.70:
            scale = rng.uniform(0.56, 0.90)
            box = (max(64, int(SPEC.width * scale)), max(64, int(SPEC.height * scale)))
            scaled = ImageOps.contain(img, box, Image.Resampling.BILINEAR)
            canvas = Image.new("RGB", (SPEC.width, SPEC.height), rng.choice(field_canvases))
            dx = rng.randint(0, max(0, SPEC.width - scaled.width))
            dy = rng.randint(0, max(0, SPEC.height - scaled.height))
            canvas.paste(scaled, (dx, dy))
            aug = canvas
        else:
            src = img
            if rng.random() < 0.5:
                w, h = src.size
                s = rng.uniform(0.82, 1.0)
                nw, nh = max(64, int(w * s)), max(64, int(h * s))
                x0 = rng.randint(0, max(0, w - nw))
                y0 = rng.randint(0, max(0, h - nh))
                src = src.crop((x0, y0, x0 + nw, y0 + nh))
            scaled = ImageOps.contain(src, (SPEC.width, SPEC.height), Image.Resampling.BILINEAR)
            canvas = Image.new("RGB", (SPEC.width, SPEC.height), tuple(fill_rgb))
            canvas.paste(scaled, ((SPEC.width - scaled.width) // 2, (SPEC.height - scaled.height) // 2))
            aug = canvas

        if rng.random() < 0.15:
            aug = aug.filter(ImageFilter.GaussianBlur(radius=rng.uniform(0.4, 1.0)))

        aug = hflip(vflip(rot_tf(color_tf(aug))))
        t = T.functional.to_image(aug).float() / 255.0
        t = (t - mean) / std
        t = erase(t)
        return t

    return transform_pil


def soft_cross_entropy(logits: torch.Tensor, y_a: torch.Tensor, y_b: torch.Tensor,
                       lam: float, class_weights: torch.Tensor) -> torch.Tensor:
    ce_a = F.cross_entropy(logits, y_a, weight=class_weights, label_smoothing=LABEL_SMOOTHING_R14)
    if lam >= 0.999:
        return ce_a
    ce_b = F.cross_entropy(logits, y_b, weight=class_weights, label_smoothing=LABEL_SMOOTHING_R14)
    return lam * ce_a + (1.0 - lam) * ce_b


def train_arm_r14(arm_name: str, seed: int, class_weights: tuple[float, ...], mixup_prob: float,
                  train_rows, train_pils, train_targets,
                  cal_rows, cal_t, val_rows, val_t, f84_rows, f84_t, aug_fn):
    ckpt = ROOT / "base/efficientnet_b0_rwightman-7f5810bc.pth"
    model = build_effnet("efficientnet_b0", ckpt, "7f5810bc", seed)
    cw_tensor = torch.tensor(class_weights, dtype=torch.float32)

    best, best_state, best_src = None, None, "raw"
    history = []
    ema_state, optimizer, scheduler = None, None, None

    for epoch in range(EPOCHS_R14):
        t0 = time.monotonic()
        if epoch == 0:
            phase = "HEAD"
            optimizer = torch.optim.AdamW(configure_effnet_r14_phase(model, "HEAD"))
            scheduler = None
        elif epoch == HEAD_EPOCHS:
            phase = "FINE_TUNE"
            optimizer = torch.optim.AdamW(configure_effnet_r14_phase(model, "FINE_TUNE"))
            scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
                optimizer, T_max=EPOCHS_R14 - HEAD_EPOCHS, eta_min=8e-6
            )
            ema_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
        else:
            phase = "HEAD" if epoch < HEAD_EPOCHS else "FINE_TUNE"

        model.train()
        freeze_batch_norm(model)
        indices = sqrt_source_balanced_indices(
            train_rows, seed + 800 + epoch * 41, per_class=EXPOSURES_PER_CLASS_R14
        )
        rng = random.Random(seed + 18000 + epoch)
        torch.manual_seed(seed + 18000 + epoch)
        total_loss = 0.0

        for start in range(0, len(indices), BATCH_SIZE):
            bidx = indices[start:start + BATCH_SIZE]
            x = torch.stack([aug_fn(train_pils[i], rng) for i in bidx])
            y = train_targets[bidx]
            if phase == "FINE_TUNE" and len(bidx) > 1 and rng.random() < mixup_prob:
                lam = max(0.65, min(0.92, rng.betavariate(0.4, 0.4)))
                perm = torch.randperm(len(bidx))
                x_in = lam * x + (1.0 - lam) * x[perm]
                y_b = y[perm]
            else:
                lam = 1.0
                x_in = x
                y_b = y

            optimizer.zero_grad()
            logits = model(x_in)
            loss = soft_cross_entropy(logits, y, y_b, lam, cw_tensor)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            if ema_state is not None:
                update_ema(ema_state, model, EMA_DECAY_R14)
            total_loss += float(loss.detach()) * len(bidx)

        if scheduler is not None:
            scheduler.step()

        candidates = [("raw", {k: v.detach().cpu().clone().contiguous() for k, v in model.state_dict().items()})]
        if ema_state is not None:
            candidates.append(("ema", {k: v.clone().contiguous() for k, v in ema_state.items()}))

        ep_best, ep_state, ep_src = None, None, "raw"
        for src_tag, st in candidates:
            model.load_state_dict(st, strict=True)
            model.eval()
            cal_l = score(model, cal_t)
            val_l = score(model, val_t)
            temp = choose_honest_temperature(cal_rows, cal_l)
            trial = max((val_report(val_rows, val_l, temp, thr) for thr in THRESHOLDS), key=val_rank)
            trial["temperature"] = temp
            trial["epoch"] = epoch + 1
            trial["phase"] = phase
            trial["weights_source"] = src_tag
            trial["train_loss"] = round(total_loss / len(indices), 4)
            trial["checks_passed"] = sum(trial["reference_checks"].values())
            if ep_best is None or (trial["checks_passed"], trial["macro_f1"], val_rank(trial)) > (
                ep_best["checks_passed"], ep_best["macro_f1"], val_rank(ep_best)
            ):
                ep_best, ep_state, ep_src = trial, st, src_tag

        model.load_state_dict(candidates[0][1], strict=True)
        elapsed = round(time.monotonic() - t0, 1)
        cm = ep_best["visible_confusion_matrix"]["counts"]
        fh_num = cm[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
        fo_num = cm[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cm[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]
        history.append({
            "epoch": epoch + 1, "phase": phase, "tag": ep_src, "loss": ep_best["train_loss"],
            "ok": ep_best["checks_passed"], "f1": round(ep_best["macro_f1"], 4),
            "recE": ep_best["per_class"][TECHNICAL_CLASSES[0]]["tp"],
            "recL": ep_best["per_class"][TECHNICAL_CLASSES[1]]["tp"],
            "fH": fh_num, "fO": fo_num, "ece": round(ep_best["ece_four_class"], 4),
            "temp": ep_best["temperature"], "thr": ep_best["threshold"], "sec": elapsed,
        })
        print(
            f"[{arm_name}] ep {epoch+1:02d}/{EPOCHS_R14} ({phase}/{ep_src}) loss={ep_best['train_loss']:.4f} "
            f"ok={ep_best['checks_passed']}/8 F1={ep_best['macro_f1']:.4f} "
            f"recE={history[-1]['recE']}/80 recL={history[-1]['recL']}/76 "
            f"fH={fh_num}/88 fO={fo_num}/43 ECE={history[-1]['ece']:.4f} "
            f"T={ep_best['temperature']} thr={ep_best['threshold']} ({elapsed}s)",
            flush=True,
        )
        if best is None or (ep_best["checks_passed"], ep_best["macro_f1"], val_rank(ep_best)) > (
            best["checks_passed"], best["macro_f1"], val_rank(best)
        ):
            best, best_state, best_src = ep_best, ep_state, ep_src

    wpath = DEST / f"{arm_name}.safetensors"
    save_file(best_state, str(wpath))
    model.load_state_dict(best_state, strict=True)
    model.eval()
    val_l = score(model, val_t)
    f84_l = score(model, f84_t)
    f84_rep = val_report(f84_rows, f84_l, best["temperature"], best["threshold"])
    lat = benchmark_cpu_inference(model, val_t)
    write_prediction_receipt(DEST / f"{arm_name}-val.json", val_rows, val_l, best["temperature"], best["threshold"])
    write_prediction_receipt(DEST / f"{arm_name}-field84.json", f84_rows, f84_l, best["temperature"], best["threshold"])
    cm84 = f84_rep["visible_confusion_matrix"]["counts"]
    fh84 = cm84[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm84[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
    fo84 = cm84[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cm84[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]
    print(
        f"==> DONE {arm_name}: VAL ok={best['checks_passed']}/8 F1={best['macro_f1']:.4f} | "
        f"Campo84 F1={f84_rep['macro_f1']:.4f} (E={f84_rep['per_class'][TECHNICAL_CLASSES[0]]['tp']}/3 "
        f"L={f84_rep['per_class'][TECHNICAL_CLASSES[1]]['tp']}/9 fH={fh84}/22 fO={fo84}/50) | lat={lat['median_ms']}ms\n",
        flush=True,
    )
    return {
        "name": arm_name, "architecture": "efficientnet_b0", "seed": seed,
        "class_weights": list(class_weights), "mixup_prob": mixup_prob,
        "weights_file": wpath.name, "weights_sha256": digest(wpath),
        "weights_mb": round(wpath.stat().st_size / 1e6, 2),
        "best_epoch": best["epoch"], "best_tag": best_src,
        "temperature": best["temperature"], "threshold": best["threshold"],
        "checks_passed": best["checks_passed"],
        "val_dec": best, "field84": f84_rep, "cpu_latency": lat, "history": history,
    }, best_state


def main() -> None:
    torch.set_num_threads(12)
    DEST.mkdir(mode=0o700, exist_ok=True)
    local_photos = DEST / "photos"
    local_photos.mkdir(mode=0o700, exist_ok=True)

    folds, challenge, additions, ledger = build_run14_dataset(local_photos)
    write(DEST / "TRAIN.json", folds["TRAIN"])
    write(DEST / "admission-ledger.json", ledger)
    print(
        f"TRAIN run-14 ready: {len(folds['TRAIN'])} rows (+{len(additions)} field rows), "
        f"counts={dict(Counter(r['stratum_code'] for r in folds['TRAIN']))}, "
        f"blocks={len({r['split_group'] for r in folds['TRAIN']})}",
        flush=True,
    )
    print("Additions by (class, source):", dict(Counter((r["stratum_code"], r["source"]) for r in additions)), flush=True)

    train_rows = folds["TRAIN"]
    cal_rows, val_rows, f84_rows = folds["VAL_CAL"], folds["VAL_DEC"], challenge

    print("Preloading & thumbnailing TRAIN images to 448px max side in RAM...", flush=True)
    train_pils = []
    for r in train_rows:
        rgb, _ = decode_image_to_rgb(resolve_r14_photo(r, local_photos).read_bytes(), SPEC)
        rgb.thumbnail((448, 448), Image.Resampling.BILINEAR)
        train_pils.append(rgb)

    cls_to_idx = {c: i for i, c in enumerate(TECHNICAL_CLASSES)}
    train_targets = torch.tensor([cls_to_idx[r["stratum_code"]] for r in train_rows], dtype=torch.long)

    def load_t(rows):
        return torch.stack([
            field_tensor(resolve_r14_photo(r, local_photos).read_bytes(), "VAL", ASPECT_FIT) for r in rows
        ])

    cal_t, val_t, f84_t = load_t(cal_rows), load_t(val_rows), load_t(f84_rows)
    aug_fn = build_r14_augment()

    reports = {}
    states = {}
    for arm_name, seed, cw, mix_p in ARMS_R14:
        rep, st = train_arm_r14(
            arm_name, seed, cw, mix_p,
            train_rows, train_pils, train_targets,
            cal_rows, cal_t, val_rows, val_t, f84_rows, f84_t, aug_fn,
        )
        reports[arm_name] = rep
        states[arm_name] = st

    # Build 5-way Model Soup strictly selected on VAL_CAL + VAL_DEC (never touching FIELD84 during search)
    s13_b0 = load_file(str(R13_DIR / "efficientnet_b0_r13.safetensors"))
    s12_bal = load_file(str(R12_DIR / "effb0_r12_balanced.safetensors"))
    pool_names = [
        "effb0_r14_balanced",
        "effb0_r14_late_field",
        "effb0_r14_strict_neg",
        "efficientnet_b0_r13",
        "effb0_r12_balanced",
    ]
    pool_states = [
        states["effb0_r14_balanced"],
        states["effb0_r14_late_field"],
        states["effb0_r14_strict_neg"],
        s13_b0,
        s12_bal,
    ]

    m_b0 = models.efficientnet_b0(weights=None)
    m_b0.classifier[-1] = nn.Linear(m_b0.classifier[-1].in_features, len(TECHNICAL_CLASSES))
    m_b0.eval()

    best_soup, best_soup_st = None, None
    soup_grid = []
    # Simplex grid of step 1/6 (sum of integer weights = 6, requiring >= 50% weight from new r14 arms)
    steps = 6
    for combo in itertools.product(range(steps + 1), repeat=len(pool_names)):
        if sum(combo) != steps:
            continue
        if (combo[0] + combo[1] + combo[2]) < 3:
            continue
        w = [c / steps for c in combo]
        st = blend_states(pool_states, w)
        m_b0.load_state_dict(st, strict=True)
        cal_l, val_l = score(m_b0, cal_t), score(m_b0, val_t)
        temp = choose_honest_temperature(cal_rows, cal_l)
        best_v = max((val_report(val_rows, val_l, temp, thr) for thr in THRESHOLDS), key=val_rank)
        ok = sum(best_v["reference_checks"].values())
        cm = best_v["visible_confusion_matrix"]["counts"]
        fh = cm[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
        fo = cm[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cm[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]
        w_map = {k: round(v, 4) for k, v in zip(pool_names, w) if v > 0}
        soup_grid.append({
            "weights": w_map, "ok": ok, "f1": round(best_v["macro_f1"], 4),
            "recE": best_v["per_class"][TECHNICAL_CLASSES[0]]["tp"],
            "recL": best_v["per_class"][TECHNICAL_CLASSES[1]]["tp"],
            "fH": fh, "fO": fo, "ece": round(best_v["ece_four_class"], 4),
            "temp": temp, "thr": best_v["threshold"],
        })
        # Rank strictly on VAL_DEC: checks_passed, macro_f1, lower false positives (-fh - 2*fo), lower ECE, val_rank
        rank_key = (
            ok,
            round(best_v["macro_f1"], 4),
            -(fh + 2 * fo),
            -round(best_v["ece_four_class"], 4),
            val_rank(best_v),
        )
        if best_soup is None or rank_key > best_soup["_rank_key"]:
            best_soup = {
                "_rank_key": rank_key,
                "weights": w_map,
                "temperature": temp,
                "threshold": best_v["threshold"],
                "checks_passed": ok,
                "val_dec": best_v,
            }
            best_soup_st = st

    best_soup.pop("_rank_key", None)
    sp = DEST / "soup_b0_r14.safetensors"
    save_file(best_soup_st, str(sp))
    m_b0.load_state_dict(best_soup_st, strict=True)
    val_l, f84_l = score(m_b0, val_t), score(m_b0, f84_t)
    f84_rep = val_report(f84_rows, f84_l, best_soup["temperature"], best_soup["threshold"])
    lat = benchmark_cpu_inference(m_b0, val_t)
    write_prediction_receipt(DEST / "soup_b0_r14-val.json", val_rows, val_l, best_soup["temperature"], best_soup["threshold"])
    write_prediction_receipt(DEST / "soup_b0_r14-field84.json", f84_rows, f84_l, best_soup["temperature"], best_soup["threshold"])
    best_soup |= {
        "name": "soup_b0_r14",
        "architecture": "efficientnet_b0",
        "weights_file": sp.name,
        "weights_sha256": digest(sp),
        "weights_mb": round(sp.stat().st_size / 1e6, 2),
        "field84": f84_rep,
        "cpu_latency": lat,
    }
    reports["soup_b0_r14"] = best_soup

    soup_grid.sort(key=lambda x: (x["ok"], x["f1"], -(x["fH"] + 2 * x["fO"])), reverse=True)
    print("\n=== RUN-14 FINAL COMPARISON (VAL DEC & CAMPO 84) ===", flush=True)
    for k, rep in reports.items():
        v = rep["val_dec"]
        f84 = rep["field84"]
        cmv = v["visible_confusion_matrix"]["counts"]
        cm84 = f84["visible_confusion_matrix"]["counts"]
        fhv = cmv[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cmv[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
        fov = cmv[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cmv[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]
        fh84 = cm84[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm84[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
        fo84 = cm84[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cm84[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]
        print(
            f"  {k:22s} | ok={rep['checks_passed']}/8 | T={rep['temperature']} thr={rep['threshold']} | "
            f"VAL F1={v['macro_f1']:.4f} (E={v['per_class'][TECHNICAL_CLASSES[0]]['tp']}/80 "
            f"L={v['per_class'][TECHNICAL_CLASSES[1]]['tp']}/76 fH={fhv}/88 fO={fov}/43 ECE={v['ece_four_class']:.4f}) | "
            f"Campo84 F1={f84['macro_f1']:.4f} (E={f84['per_class'][TECHNICAL_CLASSES[0]]['tp']}/3 "
            f"L={f84['per_class'][TECHNICAL_CLASSES[1]]['tp']}/9 fH={fh84}/22 fO={fo84}/50 ECE={f84['ece_four_class']:.4f}) | "
            f"lat={rep['cpu_latency']['median_ms']}ms",
            flush=True,
        )

    write(DEST / "results.json", {
        "train_rows": len(train_rows),
        "train_additions": len(additions),
        "train_manifest_sha256": digest(DEST / "TRAIN.json"),
        "candidates": reports,
        "b0_soup_top10": soup_grid[:10],
        "g2_credit": False,
        "production_authorized": False,
    })


if __name__ == "__main__":
    main()
