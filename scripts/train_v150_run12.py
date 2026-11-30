"""Run-12: Diversify TRAIN with visually audited observed PlantDoc + disjoint iNaturalist + Pineapple,
train 3 balanced EfficientNet-B0 arms, and build a single-checkpoint Model Soup targeting 8/8 on VAL DEC.

Strictly preserves VAL_CAL (212), VAL_DEC (287), Campo 84 (84), run-05, and Lemberge byte-for-byte.
"""

from collections import Counter, defaultdict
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
from evaluate_v150_external_clean_v2 import VISUAL_EXCLUDE_INDICES
from run_v150_field_experiment import (
    ASPECT_FIT, SPEC, THRESHOLDS, decode_image_to_rgb, field_tensor,
    score, val_rank, val_report, write_prediction_receipt,
)
from train_v150_run08 import (
    CHALLENGE, REF_RUN05_RESULTS_SHA256, RUN05, benchmark_cpu_inference,
    freeze_batch_norm, sqrt_source_balanced_indices,
)
from train_v150_run09 import (
    BATCH_SIZE, EMA_DECAY, EPOCHS, HEAD_EPOCHS,
    build_effnet, build_r09_augment, configure_effnet_phase, update_ema,
)
from train_v150_run11 import blend_states, resolve_r11_photo, soup_rank

DEST = ROOT / "run-12"
EXT_V2 = ROOT / "external-v150-clean-v2"
EXT_V1 = ROOT / "external-v150-mobile"
R08_WEIGHTS = ROOT / "run-08/efficientnet_b0.safetensors"
R09_WEIGHTS = ROOT / "run-09/efficientnet_b0.safetensors"
R08_SHA = "7758e44123f8bc1aa4ae5791563473dc59164c05c10d821b6bab15815015595e"
R09_SHA = "3584b88837a6447f33be79b3dc88780fa93718c6a54e9c06590e48c486f90ed2"

EXPOSURES_PER_CLASS_R12 = 280  # 1120 exposures/epoch across 4 classes
LABEL_SMOOTHING_R12 = 0.05

ARMS = [
    ("effb0_r12_balanced", 1521, (1.22, 1.22, 1.00, 1.10)),
    ("effb0_r12_early_lift", 1522, (1.30, 1.20, 1.00, 1.12)),
    ("effb0_r12_strong_neg", 1523, (1.25, 1.25, 1.02, 1.18)),
]


def resolve_r12_photo(row: dict, local_photos: Path) -> Path:
    for ext in (".jpg", ".png"):
        cand = local_photos / f"{row['sha256']}{ext}"
        if cand.is_file():
            return cand
    return resolve_r11_photo(row, ROOT / "run-11/photos")


def build_run12_dataset(local_photos: Path):
    if digest(RUN05 / "results.json") != REF_RUN05_RESULTS_SHA256:
        raise ValueError("Historical run-05 results.json changed")

    folds = {
        "TRAIN": read("run-11/TRAIN.json"),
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

    def try_admit(rec: dict, raw_bytes: bytes | None, reason: str | None):
        nonlocal additions, ledger
        row = dict(rec)
        if reason is None and raw_bytes is not None:
            actual = hashlib.sha256(raw_bytes).hexdigest()
            row["sha256"] = actual
            try:
                rgb, pf = decode_image_to_rgb(raw_bytes, SPEC)
            except Exception as exc:
                reason = f"DECODE_OR_LIMIT:{exc}"
            else:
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
            "reason": reason or "VERIFIED_OBSERVED_SOURCE_ADMITTED_RUN12_TRAIN",
        })

    # 1. Admit all visually clean PREFLIGHT_PASS rows from observed EXTERNAL-v2 (PlantDoc CC-BY-4.0 + disjoint iNaturalist)
    ext_v2_audit = json.loads((EXT_V2 / "preflight-audit.json").read_text())
    for r in ext_v2_audit:
        stratum = r["stratum_code"]
        sidx = r.get("screen_idx")
        is_clean = r.get("preflight_status") == "PREFLIGHT_PASS" and sidx not in VISUAL_EXCLUDE_INDICES[stratum]
        if r["source"] == "iNaturalist:2026-11-28:potato-healthy-external-v2":
            split_group = f"inat_r12:{r.get('observer_login')}:{r.get('observed_on') or r['archive_key']}"
            gbasis = "UNIQUE_DISJOINT_INATURALIST_OBSERVER"
        else:
            split_group = f"plantdoc_r12:{r['source_label']}:{Path(r['archive_member']).name}"
            gbasis = "PLANTDOC_WEB_FIELD_FILE_DEDUPED_BY_DHASH"
        rec = {
            "image_id": f"{r['source']}:{r['archive_member']}",
            "source": r["source"],
            "source_path": r["archive_member"],
            "stratum_code": stratum,
            "source_label": r["source_label"],
            "license": r["license"],
            "license_evidence_url": r["license_evidence_url"],
            "url": r["url"],
            "attribution": r["attribution"],
            "split_group": split_group,
            "group_basis": gbasis,
            "admission_basis": "OBSERVED_EXTERNAL_V2_ADMITTED_TO_TRAIN_BY_USER_APPROVAL",
        }
        if is_clean:
            raw = (EXT_V2 / r["local_relpath"]).read_bytes()
            try_admit(rec, raw, None)
        else:
            try_admit(rec, None, r.get("exclude_reason") or "VISUAL_SCREEN_WATERMARK_STUDIO_SLIDE_OR_MISLABELED")

    # 2. Admit 40 unique Pineapple OTHER_CROP specimens (10 per subclass) from observed EXTERNAL-v1 (zenodo.21893516 CC-BY-4.0)
    ext_v1_manifest = json.loads((EXT_V1 / "sealed/manifest.json").read_text())
    by_sub = defaultdict(list)
    for r in ext_v1_manifest:
        if r["source"] == "10.5281/zenodo.21893516" and r["stratum_code"] == "OTHER_CROP":
            by_sub[r["source_label"]].append(r)
    for sub in sorted(by_sub):
        picked = sorted(by_sub[sub], key=lambda x: x["specimen_id"])[:10]
        for r in picked:
            rec = {
                "image_id": r["image_id"],
                "source": r["source"],
                "source_path": r["archive_member"],
                "stratum_code": "OTHER_CROP",
                "source_label": r["source_label"],
                "license": r["license"],
                "license_evidence_url": r["license_evidence_url"],
                "url": r["url"],
                "attribution": r["attribution"],
                "split_group": r["split_group"],
                "group_basis": r["group_basis"],
                "admission_basis": "OBSERVED_EXTERNAL_V1_PINEAPPLE_ADMITTED_TO_TRAIN_BY_USER_APPROVAL",
            }
            raw = (EXT_V1 / "sealed/photos" / f"{r['sha256']}.jpg").read_bytes()
            try_admit(rec, raw, None)

    folds["TRAIN"] = folds["TRAIN"] + additions
    verify_folds([*folds.values(), challenge])
    return folds, challenge, additions, ledger


def train_arm_r12(arm_name: str, seed: int, class_weights: tuple[float, ...],
                  train_rows, train_pils, train_targets,
                  cal_rows, cal_t, val_rows, val_t, f84_rows, f84_t, aug_fn):
    ckpt = ROOT / "base/efficientnet_b0_rwightman-7f5810bc.pth"
    model = build_effnet("efficientnet_b0", ckpt, "7f5810bc", seed)
    criterion = nn.CrossEntropyLoss(
        weight=torch.tensor(class_weights, dtype=torch.float32),
        label_smoothing=LABEL_SMOOTHING_R12,
    )
    best, best_state, best_tag = None, None, "raw"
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
        indices = sqrt_source_balanced_indices(train_rows, seed + 700 + epoch * 37, per_class=EXPOSURES_PER_CLASS_R12)
        rng = random.Random(seed + 16000 + epoch)
        torch.manual_seed(seed + 16000 + epoch)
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
                update_ema(ema_state, model, EMA_DECAY)
            total_loss += float(loss.detach()) * len(bidx)
        if scheduler is not None:
            scheduler.step()

        candidates = [("raw", {k: v.detach().cpu().clone().contiguous() for k, v in model.state_dict().items()})]
        if ema_state is not None:
            candidates.append(("ema", {k: v.clone().contiguous() for k, v in ema_state.items()}))

        ep_best, ep_state, ep_tag = None, None, "raw"
        for tag, st in candidates:
            model.load_state_dict(st, strict=True)
            model.eval()
            cal_l = score(model, cal_t)
            val_l = score(model, val_t)
            temp = choose_temperature(cal_rows, cal_l)
            trial = max((val_report(val_rows, val_l, temp, thr) for thr in THRESHOLDS), key=val_rank)
            trial["temperature"] = temp
            trial["epoch"] = epoch + 1
            trial["phase"] = phase
            trial["weights_source"] = tag
            trial["train_loss"] = round(total_loss / len(indices), 4)
            trial["checks_passed"] = sum(trial["reference_checks"].values())
            if ep_best is None or (trial["checks_passed"], val_rank(trial)) > (ep_best["checks_passed"], val_rank(ep_best)):
                ep_best, ep_state, ep_tag = trial, st, tag

        model.load_state_dict(candidates[0][1], strict=True)
        elapsed = round(time.monotonic() - t0, 1)
        cm = ep_best["visible_confusion_matrix"]["counts"]
        fh_num = cm[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
        fo_num = cm[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cm[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]
        history.append({
            "epoch": epoch + 1, "phase": phase, "tag": ep_tag, "loss": ep_best["train_loss"],
            "ok": ep_best["checks_passed"], "f1": round(ep_best["macro_f1"], 4),
            "recE": ep_best["per_class"][TECHNICAL_CLASSES[0]]["tp"],
            "recL": ep_best["per_class"][TECHNICAL_CLASSES[1]]["tp"],
            "fH": fh_num, "fO": fo_num, "ece": round(ep_best["ece_four_class"], 4),
            "thr": ep_best["threshold"], "sec": elapsed,
        })
        print(
            f"[{arm_name}] ep {epoch+1:02d}/{EPOCHS} ({phase}/{ep_tag}) loss={ep_best['train_loss']:.4f} "
            f"ok={ep_best['checks_passed']}/8 F1={ep_best['macro_f1']:.4f} "
            f"recE={history[-1]['recE']}/80 recL={history[-1]['recL']}/76 "
            f"fH={fh_num}/88 fO={fo_num}/43 ECE={history[-1]['ece']:.4f} thr={ep_best['threshold']} ({elapsed}s)",
            flush=True,
        )
        if best is None or (ep_best["checks_passed"], val_rank(ep_best)) > (best["checks_passed"], val_rank(best)):
            best, best_state, best_tag = ep_best, ep_state, ep_tag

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
    return {
        "arm": arm_name, "seed": seed, "class_weights": list(class_weights),
        "weights_file": wpath.name, "weights_sha256": digest(wpath),
        "best_epoch": best["epoch"], "best_tag": best_tag,
        "temperature": best["temperature"], "threshold": best["threshold"],
        "checks_passed": best["checks_passed"],
        "val_dec": best, "field84": f84_rep, "cpu_latency": lat, "history": history,
    }, best_state


def main():
    torch.set_num_threads(4)
    DEST.mkdir(mode=0o700, exist_ok=True)
    local_photos = DEST / "photos"
    local_photos.mkdir(mode=0o700, exist_ok=True)

    folds, challenge, additions, ledger = build_run12_dataset(local_photos)
    write(DEST / "TRAIN.json", folds["TRAIN"])
    write(DEST / "admission-ledger.json", ledger)
    print(
        f"TRAIN run-12 ready: {len(folds['TRAIN'])} rows (+{len(additions)} new), "
        f"counts={dict(Counter(r['stratum_code'] for r in folds['TRAIN']))}, "
        f"blocks={len({r['split_group'] for r in folds['TRAIN']})}",
        flush=True,
    )

    train_rows = folds["TRAIN"]
    cal_rows, val_rows, f84_rows = folds["VAL_CAL"], folds["VAL_DEC"], challenge
    train_pils = [decode_image_to_rgb(resolve_r12_photo(r, local_photos).read_bytes(), SPEC)[0] for r in train_rows]
    cls_to_idx = {c: i for i, c in enumerate(TECHNICAL_CLASSES)}
    train_targets = torch.tensor([cls_to_idx[r["stratum_code"]] for r in train_rows], dtype=torch.long)

    def load_t(rows):
        return torch.stack([
            field_tensor(resolve_r12_photo(r, local_photos).read_bytes(), "VAL", ASPECT_FIT) for r in rows
        ])

    cal_t, val_t, f84_t = load_t(cal_rows), load_t(val_rows), load_t(f84_rows)
    aug_fn = build_r09_augment()

    arm_reports, arm_states = {}, {}
    for arm_name, seed, cw in ARMS:
        rep, st = train_arm_r12(
            arm_name, seed, cw, train_rows, train_pils, train_targets,
            cal_rows, cal_t, val_rows, val_t, f84_rows, f84_t, aug_fn,
        )
        arm_reports[arm_name] = rep
        arm_states[arm_name] = st

    # Model Soup over run-09 + the 3 new run-12 arms (0.25-step simplex = 35 fast points, strictly on VAL_CAL + VAL_DEC)
    if digest(R09_WEIGHTS) != R09_SHA:
        raise ValueError("Source run-09 checkpoint changed")
    s09 = load_file(str(R09_WEIGHTS))
    pool = [s09, arm_states["effb0_r12_balanced"], arm_states["effb0_r12_early_lift"], arm_states["effb0_r12_strong_neg"]]
    names = ["r09", "r12_bal", "r12_early", "r12_neg"]

    grid = []
    for a in range(0, 5):
        for b in range(0, 5 - a):
            for c in range(0, 5 - a - b):
                d = 4 - a - b - c
                grid.append([a / 4, b / 4, c / 4, d / 4])

    model = models.efficientnet_b0(weights=None)
    model.classifier[-1] = nn.Linear(model.classifier[-1].in_features, len(TECHNICAL_CLASSES))
    model.eval()

    best_soup, best_soup_state = None, None
    top_soups = []
    for w in grid:
        st = blend_states(pool, w)
        model.load_state_dict(st, strict=True)
        cal_l = score(model, cal_t)
        val_l = score(model, val_t)
        temp = choose_temperature(cal_rows, cal_l)
        best_v = max((val_report(val_rows, val_l, temp, thr) for thr in THRESHOLDS), key=val_rank)
        ok = sum(best_v["reference_checks"].values())
        cm = best_v["visible_confusion_matrix"]["counts"]
        fh = cm[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
        fo = cm[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cm[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]
        entry = {
            "weights": dict(zip(names, w)),
            "temperature": temp,
            "threshold": best_v["threshold"],
            "checks_passed": ok,
            "val_dec": best_v,
        }
        top_soups.append({
            "weights": entry["weights"], "ok": ok, "f1": round(best_v["macro_f1"], 4),
            "recE": best_v["per_class"][TECHNICAL_CLASSES[0]]["tp"],
            "recL": best_v["per_class"][TECHNICAL_CLASSES[1]]["tp"],
            "fH": fh, "fO": fo, "ece": round(best_v["ece_four_class"], 4),
            "thr": best_v["threshold"],
            "fails": [k for k, v in best_v["reference_checks"].items() if not v],
        })
        if best_soup is None or (ok, best_v["macro_f1"], val_rank(best_v)) > (
            best_soup["checks_passed"], best_soup["val_dec"]["macro_f1"], val_rank(best_soup["val_dec"])
        ):
            best_soup, best_soup_state = entry, st

    soup_path = DEST / "soup_r12_best.safetensors"
    save_file(best_soup_state, str(soup_path))
    model.load_state_dict(best_soup_state, strict=True)
    val_l = score(model, val_t)
    f84_l = score(model, f84_t)
    f84_rep = val_report(f84_rows, f84_l, best_soup["temperature"], best_soup["threshold"])
    lat = benchmark_cpu_inference(model, val_t)
    write_prediction_receipt(DEST / "soup_r12_best-val.json", val_rows, val_l, best_soup["temperature"], best_soup["threshold"])
    write_prediction_receipt(DEST / "soup_r12_best-field84.json", f84_rows, f84_l, best_soup["temperature"], best_soup["threshold"])

    best_soup["weights_file"] = soup_path.name
    best_soup["weights_sha256"] = digest(soup_path)
    best_soup["field84"] = f84_rep
    best_soup["cpu_latency"] = lat

    cm_f84 = f84_rep["visible_confusion_matrix"]["counts"]
    fh_84 = cm_f84[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm_f84[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
    top_soups.sort(key=lambda x: (x["ok"], x["f1"]), reverse=True)
    print("\n=== TOP 8 RUN-12 MODEL SOUPS (VAL DEC) ===", flush=True)
    for row in top_soups[:8]:
        print(" ", row, flush=True)
    print(
        f"\nWINNER soup_r12_best: ok={best_soup['checks_passed']}/8 | "
        f"VAL F1={best_soup['val_dec']['macro_f1']:.4f} | "
        f"F84 F1={f84_rep['macro_f1']:.4f} (fH={fh_84}/22) | "
        f"lat={lat['median_ms']}ms | sha={best_soup['weights_sha256'][:16]}",
        flush=True,
    )

    write(DEST / "results.json", {
        "train_rows": len(train_rows),
        "train_additions": len(additions),
        "train_manifest_sha256": digest(DEST / "TRAIN.json"),
        "arms": arm_reports,
        "soup_best": best_soup,
        "soup_top10": top_soups[:10],
        "g2_credit": False,
        "production_authorized": False,
    })


if __name__ == "__main__":
    main()
