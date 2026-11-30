"""Run-11: Diversify POTATO_EARLY_BLIGHT & POTATO_LATE_BLIGHT in TRAIN + 2 EfficientNet-B0 arms + Model Soup targeting 8/8 VAL DEC."""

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
    BATCH_SIZE, EMA_DECAY, EPOCHS, EXPOSURES_PER_CLASS, HEAD_EPOCHS, LABEL_SMOOTHING,
    build_effnet, build_r09_augment, configure_effnet_phase, resolve_r09_photo, update_ema,
)

DEST = ROOT / "run-11"
PREP11 = ROOT / "run-11-prep"
R08_WEIGHTS = ROOT / "run-08/efficientnet_b0.safetensors"
R09_WEIGHTS = ROOT / "run-09/efficientnet_b0.safetensors"
R08_SHA = "7758e44123f8bc1aa4ae5791563473dc59164c05c10d821b6bab15815015595e"
R09_SHA = "3584b88837a6447f33be79b3dc88780fa93718c6a54e9c06590e48c486f90ed2"

# Visually & metadata-verified potato foliage observations from run-11-prep contact sheets
# (1-based indices in train_candidates_meta.json["inat"]; excluded fruits, microscopy, tomato, non-potato species)
INAT_EARLY_ADMIT = {10, 11, 15, 17, 21, 26, 34, 39, 40, 41}
INAT_LATE_ADMIT = {48, 53, 55, 56, 61, 67, 70, 74, 86}
# 1-based indices in train_candidates_meta.json["wiki"] (excluded W02 tomato, W04 landscape)
WIKI_EARLY_ADMIT = {1, 3}

ARMS = [
    ("effb0_r11_bal", 1511, (1.22, 1.28, 1.00, 1.10)),
    ("effb0_r11_strong_reject", 1512, (1.18, 1.32, 1.00, 1.18)),
]


def resolve_r11_photo(row: dict, local_photos: Path) -> Path:
    for ext in (".jpg", ".png"):
        cand = local_photos / f"{row['sha256']}{ext}"
        if cand.is_file():
            return cand
    return resolve_r09_photo(row, ROOT / "run-09/photos")


def build_run11_dataset(local_photos: Path):
    if digest(RUN05 / "results.json") != REF_RUN05_RESULTS_SHA256:
        raise ValueError("Historical run-05 results.json changed")

    folds = {
        "TRAIN": read("run-09/TRAIN.json"),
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

    meta = json.loads((PREP11 / "train_candidates_meta.json").read_text())
    additions, ledger = [], []

    def try_admit(rec: dict, local_file: Path | None, reason: str | None):
        nonlocal additions, ledger
        row = dict(rec)
        if reason is None and local_file is not None and local_file.is_file():
            raw_bytes = local_file.read_bytes()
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
            "reason": reason or "VERIFIED_RIGHTS_LABELS_VISUAL_AND_ISOLATION",
        })

    for idx, r in enumerate(meta["inat"], 1):
        admit = idx in INAT_EARLY_ADMIT or idx in INAT_LATE_ADMIT
        stratum = r["stratum_code"]
        src_key = (
            "iNaturalist:potato-field-Alternaria-r11"
            if stratum == "POTATO_EARLY_BLIGHT"
            else "iNaturalist:potato-field-Phytophthora-r11"
        )
        rec = {
            "image_id": f"inaturalist:photo:{r['photo_id']}",
            "source": src_key,
            "source_path": f"observations/{r['obs_id']}/photos/{r['photo_id']}",
            "stratum_code": stratum,
            "source_label": r["sci"],
            "license": r["license"].upper(),
            "license_evidence_url": r["license_evidence_url"],
            "url": r["url"],
            "attribution": r["attribution"] or r["user"],
            "split_group": f"inat:{r['user']}:{r['day'] or r['obs_id']}",
            "group_basis": "INAT_OBSERVER_DAY_BLOCK",
            "scope_note": "ACADEMIC_DEVELOPMENT_ONLY" if "nc" in r["license"].lower() else "CC_OPEN_DEVELOPMENT",
        }
        try_admit(rec, Path(r["local_file"]) if admit else None, None if admit else "VISUAL_OR_HOST_SCREEN_EXCLUDED")

    for idx, r in enumerate(meta["wiki"], 1):
        admit = idx in WIKI_EARLY_ADMIT
        rec = {
            "image_id": f"wikimedia:{r['title']}",
            "source": "wikimedia:alternaria-solani-field-r11",
            "source_path": r["title"],
            "stratum_code": r["stratum_code"],
            "source_label": "Alternaria solani",
            "license": r["license"],
            "license_evidence_url": r["url"],
            "url": r["url"],
            "attribution": r["artist"] or "Wikimedia Commons contributor",
            "split_group": f"wikimedia:{r['title']}",
            "group_basis": "COMMONS_FILE_BLOCK",
        }
        try_admit(rec, Path(r["local_file"]) if admit else None, None if admit else "VISUAL_OR_HOST_SCREEN_EXCLUDED")

    folds["TRAIN"] = folds["TRAIN"] + additions
    verify_folds([*folds.values(), challenge])
    return folds, challenge, additions, ledger


def train_arm(arm_name: str, seed: int, class_weights: tuple[float, ...],
              train_rows, train_pils, train_targets,
              cal_rows, cal_t, val_rows, val_t, f84_rows, f84_t, aug_fn):
    ckpt = ROOT / "base/efficientnet_b0_rwightman-7f5810bc.pth"
    model = build_effnet("efficientnet_b0", ckpt, "7f5810bc", seed)
    criterion = nn.CrossEntropyLoss(
        weight=torch.tensor(class_weights, dtype=torch.float32),
        label_smoothing=LABEL_SMOOTHING,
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
        indices = sqrt_source_balanced_indices(train_rows, seed + 700 + epoch * 37, per_class=EXPOSURES_PER_CLASS)
        rng = random.Random(seed + 15000 + epoch)
        torch.manual_seed(seed + 15000 + epoch)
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
            if ep_best is None or val_rank(trial) > val_rank(ep_best):
                ep_best, ep_state, ep_tag = trial, st, tag

        # Restore raw weights to model for continuing SGD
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
            "fH": fh_num,
            "fO": fo_num,
            "thr": ep_best["threshold"], "sec": elapsed,
        })
        print(
            f"[{arm_name}] ep {epoch+1:02d}/{EPOCHS} ({phase}/{ep_tag}) loss={ep_best['train_loss']:.4f} "
            f"ok={ep_best['checks_passed']}/8 F1={ep_best['macro_f1']:.4f} "
            f"recE={history[-1]['recE']}/80 recL={history[-1]['recL']}/76 "
            f"fH={history[-1]['fH']}/88 fO={history[-1]['fO']}/43 thr={ep_best['threshold']} ({elapsed}s)",
            flush=True,
        )
        if best is None or val_rank(ep_best) > val_rank(best):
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


def blend_states(states: list[dict], weights: list[float]) -> dict:
    keys = states[0].keys()
    out = {}
    for k in keys:
        if states[0][k].is_floating_point():
            acc = None
            for st, w in zip(states, weights):
                if w == 0.0:
                    continue
                term = w * st[k]
                acc = term if acc is None else acc + term
            out[k] = acc.contiguous()
        else:
            out[k] = states[-1][k].clone().contiguous()
    return out


def soup_rank(entry: dict):
    """Strict VAL_DEC selection key: maximize G0 checks passed, then val_rank."""
    return (entry["checks_passed"], val_rank(entry["val_dec"]), entry["val_dec"]["macro_f1"])


def main():
    torch.set_num_threads(4)
    DEST.mkdir(mode=0o700, exist_ok=True)
    local_photos = DEST / "photos"
    local_photos.mkdir(mode=0o700, exist_ok=True)

    folds, challenge, additions, ledger = build_run11_dataset(local_photos)
    write(DEST / "TRAIN.json", folds["TRAIN"])
    write(DEST / "admission-ledger.json", ledger)
    print(
        f"TRAIN run-11 ready: {len(folds['TRAIN'])} rows (+{len(additions)} new), "
        f"counts={dict(Counter(r['stratum_code'] for r in folds['TRAIN']))}, "
        f"blocks={len({r['split_group'] for r in folds['TRAIN']})}",
        flush=True,
    )

    train_rows = folds["TRAIN"]
    cal_rows, val_rows, f84_rows = folds["VAL_CAL"], folds["VAL_DEC"], challenge
    train_pils = [decode_image_to_rgb(resolve_r11_photo(r, local_photos).read_bytes(), SPEC)[0] for r in train_rows]
    cls_to_idx = {c: i for i, c in enumerate(TECHNICAL_CLASSES)}
    train_targets = torch.tensor([cls_to_idx[r["stratum_code"]] for r in train_rows], dtype=torch.long)

    def load_t(rows):
        return torch.stack([
            field_tensor(resolve_r11_photo(r, local_photos).read_bytes(), "VAL", ASPECT_FIT) for r in rows
        ])

    cal_t, val_t, f84_t = load_t(cal_rows), load_t(val_rows), load_t(f84_rows)
    aug_fn = build_r09_augment()

    arm_reports = {}
    arm_states = {}
    for arm_name, seed, cw in ARMS:
        rep, st = train_arm(
            arm_name, seed, cw, train_rows, train_pils, train_targets,
            cal_rows, cal_t, val_rows, val_t, f84_rows, f84_t, aug_fn,
        )
        arm_reports[arm_name] = rep
        arm_states[arm_name] = st

    # Model Soup across run-08, run-09, and both run-11 EfficientNet-B0 checkpoints (strictly on VAL_CAL / VAL_DEC)
    if digest(R08_WEIGHTS) != R08_SHA or digest(R09_WEIGHTS) != R09_SHA:
        raise ValueError("Source run-08/run-09 checkpoints changed")
    s08 = load_file(str(R08_WEIGHTS))
    s09 = load_file(str(R09_WEIGHTS))
    s11a = arm_states["effb0_r11_bal"]
    s11b = arm_states["effb0_r11_strong_reject"]
    pool = [s08, s09, s11a, s11b]
    names = ["r08", "r09", "r11a", "r11b"]

    # Deterministic 20%-step simplex grid (56 points) evaluated strictly on VAL_CAL + VAL_DEC
    grid = []
    for a in range(0, 6):
        for b in range(0, 6 - a):
            for c in range(0, 6 - a - b):
                d = 5 - a - b - c
                if sum(x > 0 for x in (a, b, c, d)) >= 2:
                    grid.append([a / 5, b / 5, c / 5, d / 5])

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
        entry = {
            "weights": dict(zip(names, w)),
            "temperature": temp,
            "threshold": best_v["threshold"],
            "checks_passed": ok,
            "val_dec": best_v,
        }
        cm_v = best_v["visible_confusion_matrix"]["counts"]
        fh_v = cm_v[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm_v[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
        fo_v = cm_v[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cm_v[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]
        top_soups.append({
            "weights": entry["weights"], "ok": ok, "f1": round(best_v["macro_f1"], 4),
            "recE": best_v["per_class"][TECHNICAL_CLASSES[0]]["tp"],
            "recL": best_v["per_class"][TECHNICAL_CLASSES[1]]["tp"],
            "fH": fh_v,
            "fO": fo_v,
            "ece": round(best_v["ece_four_class"], 4),
            "thr": best_v["threshold"],
        })
        if best_soup is None or soup_rank(entry) > soup_rank(best_soup):
            best_soup, best_soup_state = entry, st

    soup_path = DEST / "soup_r11_best.safetensors"
    save_file(best_soup_state, str(soup_path))
    model.load_state_dict(best_soup_state, strict=True)
    val_l = score(model, val_t)
    f84_l = score(model, f84_t)
    f84_rep = val_report(f84_rows, f84_l, best_soup["temperature"], best_soup["threshold"])
    lat = benchmark_cpu_inference(model, val_t)
    write_prediction_receipt(DEST / "soup_r11_best-val.json", val_rows, val_l, best_soup["temperature"], best_soup["threshold"])
    write_prediction_receipt(DEST / "soup_r11_best-field84.json", f84_rows, f84_l, best_soup["temperature"], best_soup["threshold"])

    best_soup["weights_file"] = soup_path.name
    best_soup["weights_sha256"] = digest(soup_path)
    best_soup["field84"] = f84_rep
    best_soup["cpu_latency"] = lat

    cm_f84 = f84_rep["visible_confusion_matrix"]["counts"]
    fh_84 = cm_f84[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm_f84[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
    top_soups.sort(key=lambda x: (x["ok"], x["f1"]), reverse=True)
    print("\n=== TOP 5 RUN-11 MODEL SOUPS (VAL DEC) ===", flush=True)
    for row in top_soups[:5]:
        print(" ", row, flush=True)
    print(
        f"WINNER soup_r11_best: ok={best_soup['checks_passed']}/8 | "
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
