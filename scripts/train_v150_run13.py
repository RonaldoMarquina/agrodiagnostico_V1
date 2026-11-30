"""Run-13: Hard-negative Tomato/Legume expansion + architecture comparison (ConvNeXt-Tiny, EfficientNet-B2, EfficientNet-B0 + Model Soup).

Preserves VAL_CAL (212), VAL_DEC (287), Campo 84 (84), run-05, and Lemberge byte-for-byte.
"""

from collections import Counter
import hashlib
import json
from pathlib import Path
import random
import time

from safetensors.torch import load_file, save_file
import torch
from torch import nn
from torchvision import models

from agro_ml.v141_training import TECHNICAL_CLASSES, choose_temperature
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
from train_v150_run09 import (
    BATCH_SIZE, HEAD_EPOCHS, build_effnet, build_r09_augment, configure_effnet_phase, update_ema,
)
from train_v150_run11 import blend_states
from train_v150_run12 import resolve_r12_photo

DEST = ROOT / "run-13"
PREP13 = ROOT / "run-13-prep"
R12_DIR = ROOT / "run-12"

# Visually verified exclusions on run-13-prep/sheets/hard_neg_{1..3}.jpg
# (watermarks, text banners, blue/white studio cutouts, split panels, flower/pod-only shots)
HARD_NEG_EXCLUDE = {
    12, 13, 14, 23, 24, 33, 35, 39, 40, 46, 49, 54, 55, 66, 67, 74, 75, 76, 79, 82, 83,
    84, 85, 86, 87, 88, 90, 91, 92, 93,
}

EXPOSURES_PER_CLASS_R13 = 280
LABEL_SMOOTHING_R13 = 0.05
CLASS_WEIGHTS_R13 = (1.25, 1.25, 1.00, 1.15)


def resolve_r13_photo(row: dict, local_photos: Path) -> Path:
    for ext in (".jpg", ".png"):
        cand = local_photos / f"{row['sha256']}{ext}"
        if cand.is_file():
            return cand
    return resolve_r12_photo(row, R12_DIR / "photos")


def build_run13_dataset(local_photos: Path):
    if digest(RUN05 / "results.json") != REF_RUN05_RESULTS_SHA256:
        raise ValueError("Historical run-05 results.json changed")

    folds = {
        "TRAIN": read("run-12/TRAIN.json"),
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

    passed = json.loads((PREP13 / "preflight-passed.json").read_text())
    additions, ledger = [], []

    for r in passed:
        sidx = r["screen_idx"]
        reason = "VISUAL_SCREEN_WATERMARK_STUDIO_OR_FLOWER" if sidx in HARD_NEG_EXCLUDE else None
        if r["source"].startswith("iNaturalist"):
            sg = f"inat_bean_r13:{r.get('observer_login')}:{r.get('observed_on') or r['archive_key']}"
            gb = "INAT_OBSERVER_DAY_BLOCK"
        else:
            sg = f"plantdoc_r13:{r['source_label']}:{Path(r['archive_member']).name}"
            gb = "PLANTDOC_WEB_FIELD_FILE_DEDUPED_BY_DHASH"

        rec = {
            "image_id": f"{r['source']}:{r['archive_member']}",
            "source": r["source"],
            "source_path": r["archive_member"],
            "stratum_code": "OTHER_CROP",
            "source_label": r["source_label"],
            "license": r["license"],
            "license_evidence_url": r["license_evidence_url"],
            "url": r["url"],
            "attribution": r["attribution"],
            "split_group": sg,
            "group_basis": gb,
            "admission_basis": "RUN13_HARD_NEGATIVE_TOMATO_LEGUME_AFTER_VISUAL_SCREEN",
        }
        if reason is None:
            raw = (PREP13 / r["local_relpath"]).read_bytes()
            actual = hashlib.sha256(raw).hexdigest()
            rec["sha256"] = actual
            rgb, pf = decode_image_to_rgb(raw, SPEC)
            dh = dhash(rgb)
            dh_int = int(dh, 16)
            if actual in known_shas or actual in lemberge_shas:
                reason = "DUPLICATE_OR_RESERVED_SHA256"
            elif any((dh_int ^ h).bit_count() <= 6 for h in known_dh):
                reason = "VISUALLY_SIMILAR_TO_EXISTING"
            elif sg in val_groups:
                reason = "HELD_VALIDATION_GROUP"
            if reason is None:
                (local_photos / f"{actual}.jpg").write_bytes(raw)
                rec |= {
                    "dhash": dh, "split": "TRAIN",
                    "width": rgb.width, "height": rgb.height,
                    "format": pf.format, "framing_metrics": framing_metrics(rgb),
                }
                known_shas.add(actual)
                known_dh.append(dh_int)
                additions.append(rec)
        ledger.append(rec | {
            "admission": "ADMITTED_DEVELOPMENT_TRAIN" if reason is None else "EXCLUDED",
            "reason": reason or "VERIFIED_RIGHTS_LABELS_VISUAL_AND_ISOLATION",
        })

    folds["TRAIN"] = folds["TRAIN"] + additions
    verify_folds([*folds.values(), challenge])
    return folds, challenge, additions, ledger


def build_convnext_tiny(ckpt_path: Path, expected_prefix: str, seed: int) -> nn.Module:
    actual = digest(ckpt_path)
    if not actual.startswith(expected_prefix):
        raise ValueError(f"ConvNeXt-Tiny checkpoint mismatch: {actual}")
    state = torch.load(ckpt_path, map_location="cpu", weights_only=True)
    model = models.convnext_tiny(weights=None)
    model.load_state_dict(state, strict=True)
    torch.manual_seed(seed)
    model.classifier[2] = nn.Linear(model.classifier[2].in_features, len(TECHNICAL_CLASSES))
    return model.cpu()


def configure_convnext_phase(model: nn.Module, phase: str) -> list[dict]:
    for p in model.parameters():
        p.requires_grad = False
    for p in model.classifier.parameters():
        p.requires_grad = True
    if phase == "HEAD":
        return [{"params": list(model.classifier.parameters()), "lr": 1.5e-3, "weight_decay": 1e-4}]
    # Unfreeze stages 3 & 4 (features[5:]) + classifier; LayerNorm stays active and adapts cleanly per image!
    backbone_params = []
    for mod in list(model.features.children())[5:]:
        for p in mod.parameters():
            p.requires_grad = True
            backbone_params.append(p)
    return [
        {"params": backbone_params, "lr": 8.0e-5, "weight_decay": 2e-2},
        {"params": list(model.classifier.parameters()), "lr": 3.0e-4, "weight_decay": 2e-2},
    ]


def train_backbone(tag_name: str, arch: str, seed: int, epochs: int, ema_decay: float,
                   class_weights: tuple[float, ...],
                   train_rows, train_pils, train_targets,
                   cal_rows, cal_t, val_rows, val_t, f84_rows, f84_t, aug_fn):
    if arch == "convnext_tiny":
        model = build_convnext_tiny(ROOT / "base/convnext_tiny-983f1562.pth", "983f1562", seed)
        cfg_fn = configure_convnext_phase
        use_freeze_bn = False
    elif arch == "efficientnet_b2":
        model = build_effnet("efficientnet_b2", ROOT / "base/efficientnet_b2_rwightman-c35c1473.pth", "c35c1473", seed)
        cfg_fn = configure_effnet_phase
        use_freeze_bn = True
    elif arch == "efficientnet_b0":
        model = build_effnet("efficientnet_b0", ROOT / "base/efficientnet_b0_rwightman-7f5810bc.pth", "7f5810bc", seed)
        cfg_fn = configure_effnet_phase
        use_freeze_bn = True
    else:
        raise ValueError(arch)

    criterion = nn.CrossEntropyLoss(
        weight=torch.tensor(class_weights, dtype=torch.float32),
        label_smoothing=LABEL_SMOOTHING_R13,
    )
    best, best_state, best_src = None, None, "raw"
    history = []
    ema_state, optimizer, scheduler = None, None, None

    for epoch in range(epochs):
        t0 = time.monotonic()
        if epoch == 0:
            phase = "HEAD"
            optimizer = torch.optim.AdamW(cfg_fn(model, "HEAD"))
            scheduler = None
        elif epoch == HEAD_EPOCHS:
            phase = "FINE_TUNE"
            optimizer = torch.optim.AdamW(cfg_fn(model, "FINE_TUNE"))
            scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
                optimizer, T_max=epochs - HEAD_EPOCHS, eta_min=8e-6
            )
            ema_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
        else:
            phase = "HEAD" if epoch < HEAD_EPOCHS else "FINE_TUNE"

        model.train()
        if use_freeze_bn:
            freeze_batch_norm(model)
        indices = sqrt_source_balanced_indices(train_rows, seed + 700 + epoch * 37, per_class=EXPOSURES_PER_CLASS_R13)
        rng = random.Random(seed + 17000 + epoch)
        torch.manual_seed(seed + 17000 + epoch)
        total_loss = 0.0
        for start in range(0, len(indices), BATCH_SIZE):
            bidx = indices[start:start + BATCH_SIZE]
            x = torch.stack([aug_fn(train_pils[i], rng) for i in bidx])
            y = train_targets[bidx]
            optimizer.zero_grad()
            logits = model(x)
            loss = criterion(logits, y)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            if ema_state is not None:
                update_ema(ema_state, model, ema_decay)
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
            temp = choose_temperature(cal_rows, cal_l)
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
            "thr": ep_best["threshold"], "sec": elapsed,
        })
        print(
            f"[{tag_name}] ep {epoch+1:02d}/{epochs} ({phase}/{ep_src}) loss={ep_best['train_loss']:.4f} "
            f"ok={ep_best['checks_passed']}/8 F1={ep_best['macro_f1']:.4f} "
            f"recE={history[-1]['recE']}/80 recL={history[-1]['recL']}/76 "
            f"fH={fh_num}/88 fO={fo_num}/43 ECE={history[-1]['ece']:.4f} thr={ep_best['threshold']} ({elapsed}s)",
            flush=True,
        )
        if best is None or (ep_best["checks_passed"], ep_best["macro_f1"], val_rank(ep_best)) > (
            best["checks_passed"], best["macro_f1"], val_rank(best)
        ):
            best, best_state, best_src = ep_best, ep_state, ep_src

    wpath = DEST / f"{tag_name}.safetensors"
    save_file(best_state, str(wpath))
    model.load_state_dict(best_state, strict=True)
    model.eval()
    val_l = score(model, val_t)
    f84_l = score(model, f84_t)
    f84_rep = val_report(f84_rows, f84_l, best["temperature"], best["threshold"])
    lat = benchmark_cpu_inference(model, val_t)
    write_prediction_receipt(DEST / f"{tag_name}-val.json", val_rows, val_l, best["temperature"], best["threshold"])
    write_prediction_receipt(DEST / f"{tag_name}-field84.json", f84_rows, f84_l, best["temperature"], best["threshold"])
    cm84 = f84_rep["visible_confusion_matrix"]["counts"]
    fh84 = cm84[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm84[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
    fo84 = cm84[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cm84[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]
    print(
        f"==> DONE {tag_name}: VAL ok={best['checks_passed']}/8 F1={best['macro_f1']:.4f} | "
        f"Campo84 F1={f84_rep['macro_f1']:.4f} (fH={fh84}/22, fO={fo84}/50) | lat={lat['median_ms']}ms\n",
        flush=True,
    )
    return {
        "name": tag_name, "architecture": arch, "seed": seed, "class_weights": list(class_weights),
        "weights_file": wpath.name, "weights_sha256": digest(wpath),
        "weights_mb": round(wpath.stat().st_size / 1e6, 2),
        "best_epoch": best["epoch"], "best_tag": best_src,
        "temperature": best["temperature"], "threshold": best["threshold"],
        "checks_passed": best["checks_passed"],
        "val_dec": best, "field84": f84_rep, "cpu_latency": lat, "history": history,
    }, best_state


def main():
    torch.set_num_threads(4)
    DEST.mkdir(mode=0o700, exist_ok=True)
    local_photos = DEST / "photos"
    local_photos.mkdir(mode=0o700, exist_ok=True)

    folds, challenge, additions, ledger = build_run13_dataset(local_photos)
    write(DEST / "TRAIN.json", folds["TRAIN"])
    write(DEST / "admission-ledger.json", ledger)
    print(
        f"TRAIN run-13 ready: {len(folds['TRAIN'])} rows (+{len(additions)} hard-neg), "
        f"counts={dict(Counter(r['stratum_code'] for r in folds['TRAIN']))}, "
        f"blocks={len({r['split_group'] for r in folds['TRAIN']})}",
        flush=True,
    )

    train_rows = folds["TRAIN"]
    cal_rows, val_rows, f84_rows = folds["VAL_CAL"], folds["VAL_DEC"], challenge
    train_pils = [decode_image_to_rgb(resolve_r13_photo(r, local_photos).read_bytes(), SPEC)[0] for r in train_rows]
    cls_to_idx = {c: i for i, c in enumerate(TECHNICAL_CLASSES)}
    train_targets = torch.tensor([cls_to_idx[r["stratum_code"]] for r in train_rows], dtype=torch.long)

    def load_t(rows):
        return torch.stack([
            field_tensor(resolve_r13_photo(r, local_photos).read_bytes(), "VAL", ASPECT_FIT) for r in rows
        ])

    cal_t, val_t, f84_t = load_t(cal_rows), load_t(val_rows), load_t(f84_rows)
    aug_fn = build_r09_augment()

    reports = {}
    states = {}
    # 1. ConvNeXt-Tiny (LayerNorm + 7x7 convs, 11 epochs: 3 HEAD + 8 FINE_TUNE)
    rep_cn, st_cn = train_backbone(
        "convnext_tiny_r13", "convnext_tiny", 1531, 11, 0.92, CLASS_WEIGHTS_R13,
        train_rows, train_pils, train_targets, cal_rows, cal_t, val_rows, val_t, f84_rows, f84_t, aug_fn,
    )
    reports["convnext_tiny_r13"] = rep_cn
    states["convnext_tiny_r13"] = st_cn

    # 2. EfficientNet-B2 (12 epochs: 3 HEAD + 9 FINE_TUNE)
    rep_b2, st_b2 = train_backbone(
        "efficientnet_b2_r13", "efficientnet_b2", 1532, 12, 0.94, CLASS_WEIGHTS_R13,
        train_rows, train_pils, train_targets, cal_rows, cal_t, val_rows, val_t, f84_rows, f84_t, aug_fn,
    )
    reports["efficientnet_b2_r13"] = rep_b2
    states["efficientnet_b2_r13"] = st_b2

    # 3. EfficientNet-B0 (13 epochs: 3 HEAD + 10 FINE_TUNE) + Model Soup with run-12 arms
    rep_b0, st_b0 = train_backbone(
        "efficientnet_b0_r13", "efficientnet_b0", 1533, 13, 0.94, (1.25, 1.25, 1.00, 1.16),
        train_rows, train_pils, train_targets, cal_rows, cal_t, val_rows, val_t, f84_rows, f84_t, aug_fn,
    )
    reports["efficientnet_b0_r13"] = rep_b0
    states["efficientnet_b0_r13"] = st_b0

    # Build EfficientNet-B0 Model Soup combining r12_bal + r12_early + r13_b0 strictly on VAL_CAL / VAL_DEC
    s12_bal = load_file(str(R12_DIR / "effb0_r12_balanced.safetensors"))
    s12_early = load_file(str(R12_DIR / "effb0_r12_early_lift.safetensors"))
    b0_pool = [s12_bal, s12_early, st_b0]
    b0_names = ["r12_bal", "r12_early", "r13_b0"]

    m_b0 = models.efficientnet_b0(weights=None)
    m_b0.classifier[-1] = nn.Linear(m_b0.classifier[-1].in_features, len(TECHNICAL_CLASSES))
    m_b0.eval()

    best_soup, best_soup_st = None, None
    soup_grid = []
    for a in range(0, 6):
        for b in range(0, 6 - a):
            c = 5 - a - b
            if c == 0:
                continue
            w = [a / 5, b / 5, c / 5]
            st = blend_states(b0_pool, w)
            m_b0.load_state_dict(st, strict=True)
            cal_l, val_l = score(m_b0, cal_t), score(m_b0, val_t)
            temp = choose_temperature(cal_rows, cal_l)
            best_v = max((val_report(val_rows, val_l, temp, thr) for thr in THRESHOLDS), key=val_rank)
            ok = sum(best_v["reference_checks"].values())
            cm = best_v["visible_confusion_matrix"]["counts"]
            fh = cm[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
            fo = cm[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cm[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]
            soup_grid.append({
                "weights": dict(zip(b0_names, w)), "ok": ok, "f1": round(best_v["macro_f1"], 4),
                "recE": best_v["per_class"][TECHNICAL_CLASSES[0]]["tp"],
                "recL": best_v["per_class"][TECHNICAL_CLASSES[1]]["tp"],
                "fH": fh, "fO": fo, "ece": round(best_v["ece_four_class"], 4), "thr": best_v["threshold"],
            })
            if best_soup is None or (ok, best_v["macro_f1"], val_rank(best_v)) > (
                best_soup["checks_passed"], best_soup["val_dec"]["macro_f1"], val_rank(best_soup["val_dec"])
            ):
                best_soup = {
                    "weights": dict(zip(b0_names, w)), "temperature": temp, "threshold": best_v["threshold"],
                    "checks_passed": ok, "val_dec": best_v,
                }
                best_soup_st = st

    sp = DEST / "soup_b0_r13.safetensors"
    save_file(best_soup_st, str(sp))
    m_b0.load_state_dict(best_soup_st, strict=True)
    val_l, f84_l = score(m_b0, val_t), score(m_b0, f84_t)
    f84_rep = val_report(f84_rows, f84_l, best_soup["temperature"], best_soup["threshold"])
    lat = benchmark_cpu_inference(m_b0, val_t)
    write_prediction_receipt(DEST / "soup_b0_r13-val.json", val_rows, val_l, best_soup["temperature"], best_soup["threshold"])
    write_prediction_receipt(DEST / "soup_b0_r13-field84.json", f84_rows, f84_l, best_soup["temperature"], best_soup["threshold"])
    best_soup |= {
        "name": "soup_b0_r13", "architecture": "efficientnet_b0",
        "weights_file": sp.name, "weights_sha256": digest(sp),
        "weights_mb": round(sp.stat().st_size / 1e6, 2),
        "field84": f84_rep, "cpu_latency": lat,
    }
    reports["soup_b0_r13"] = best_soup

    soup_grid.sort(key=lambda x: (x["ok"], x["f1"]), reverse=True)
    print("\n=== RUN-13 FINAL COMPARISON (VAL DEC & CAMPO 84) ===", flush=True)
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
            f"  {k:20s} | ok={rep['checks_passed']}/8 | VAL F1={v['macro_f1']:.4f} "
            f"(E={v['per_class'][TECHNICAL_CLASSES[0]]['tp']}/80 L={v['per_class'][TECHNICAL_CLASSES[1]]['tp']}/76 "
            f"fH={fhv}/88 fO={fov}/43 ECE={v['ece_four_class']:.4f}) | "
            f"Campo84 F1={f84['macro_f1']:.4f} (fH={fh84}/22 fO={fo84}/50) | lat={rep['cpu_latency']['median_ms']}ms",
            flush=True,
        )

    write(DEST / "results.json", {
        "train_rows": len(train_rows),
        "train_additions": len(additions),
        "train_manifest_sha256": digest(DEST / "TRAIN.json"),
        "candidates": reports,
        "b0_soup_top5": soup_grid[:5],
        "g2_credit": False,
        "production_authorized": False,
    })


if __name__ == "__main__":
    main()
