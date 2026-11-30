"""Run-10: Balanced disease-weighted EfficientNet-B0 targeting 8/8 G0 criteria on VAL_DEC."""
from collections import Counter, defaultdict
import csv
import hashlib
import json
from pathlib import Path
import random
import time

from PIL import Image
from safetensors.torch import save_file
import torch
from torch import nn

from agro_ml.v141_training import TECHNICAL_CLASSES, choose_temperature
from audit_v150_cajamarca_errors import ROOT, digest, read, write
from report_v150_rejection import EARLY, HEALTHY, LATE, OTHER, OUTPUTS, matrix, metrics, replay
from run_v150_field_experiment import (
    ASPECT_FIT, SEED, SPEC, THRESHOLDS,
    decode_image_to_rgb, field_tensor, score, val_rank, val_report, write_prediction_receipt,
)
from train_v150_run08 import (
    CHALLENGE, REF_RUN05_RESULTS_SHA256, RUN05, benchmark_cpu_inference,
    freeze_batch_norm, sqrt_source_balanced_indices,
)
from train_v150_run09 import (
    RUN08, build_effnet, build_r09_augment, configure_effnet_phase,
    resolve_r09_photo, update_ema,
)

DEST = ROOT / "run-10"
RUN09 = ROOT / "run-09"
CKPT_B0 = ROOT / "base/efficientnet_b0_rwightman-7f5810bc.pth"
CKPT_B0_PREFIX = "7f5810bc"

ARMS = [
    {
        "name": "effb0_bal_130",
        "class_weights": (1.30, 1.30, 1.00, 1.05),
        "backbone_lr": 1.4e-4,
        "head_lr": 4.5e-4,
        "label_smoothing": 0.06,
        "seed": SEED,
        "epochs": 16,
        "head_epochs": 3,
        "exposures_per_class": 260,
        "ema_decay": 0.94,
    },
    {
        "name": "effb0_bal_125",
        "class_weights": (1.25, 1.28, 1.00, 1.05),
        "backbone_lr": 1.2e-4,
        "head_lr": 4.0e-4,
        "label_smoothing": 0.07,
        "seed": SEED + 17,
        "epochs": 16,
        "head_epochs": 3,
        "exposures_per_class": 260,
        "ema_decay": 0.95,
    },
]
BATCH_SIZE = 32


def configure_phase_custom(model: nn.Module, phase: str, backbone_lr: float, head_lr: float) -> list[dict]:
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
        {"params": backbone_params, "lr": backbone_lr, "weight_decay": 1e-2},
        {"params": head_params, "lr": head_lr, "weight_decay": 1e-2},
    ]


def train_arm(cfg: dict, train_rows: list, train_pils: list, train_targets: torch.Tensor,
              cal_rows: list, cal_tensors: torch.Tensor,
              val_rows: list, val_tensors: torch.Tensor,
              f84_rows: list, f84_tensors: torch.Tensor,
              aug_fn):
    name = cfg["name"]
    seed = cfg["seed"]
    epochs = cfg["epochs"]
    head_epochs = cfg["head_epochs"]
    model = build_effnet("efficientnet_b0", CKPT_B0, CKPT_B0_PREFIX, seed)
    criterion = nn.CrossEntropyLoss(
        weight=torch.tensor(cfg["class_weights"], dtype=torch.float32),
        label_smoothing=cfg["label_smoothing"],
    )
    best, best_state, best_logits, best_tag = None, None, None, "raw"
    history = []
    ema_state = None
    optimizer = None
    scheduler = None

    for epoch in range(epochs):
        t0 = time.monotonic()
        if epoch == 0:
            phase = "HEAD"
            optimizer = torch.optim.AdamW(
                configure_phase_custom(model, "HEAD", cfg["backbone_lr"], cfg["head_lr"])
            )
            scheduler = None
        elif epoch == head_epochs:
            phase = "FINE_TUNE"
            optimizer = torch.optim.AdamW(
                configure_phase_custom(model, "FINE_TUNE", cfg["backbone_lr"], cfg["head_lr"])
            )
            scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
                optimizer, T_max=epochs - head_epochs, eta_min=1e-5
            )
            ema_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
        else:
            phase = "HEAD" if epoch < head_epochs else "FINE_TUNE"

        model.train()
        freeze_batch_norm(model)

        indices = sqrt_source_balanced_indices(
            train_rows, seed + 1200 + epoch * 41, per_class=cfg["exposures_per_class"]
        )
        rng = random.Random(seed + 21000 + epoch)
        torch.manual_seed(seed + 21000 + epoch)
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
                update_ema(ema_state, model, cfg["ema_decay"])
            total_loss += float(loss.detach()) * len(batch_idx)

        if scheduler is not None:
            scheduler.step()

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
            checks_ok = sum(trial["reference_checks"].values())
            print(
                f"[{name:13s}|{tag}] ep={epoch+1:2d}/{epochs} ({phase:9s}) loss={trial['train_loss']:.4f} "
                f"ok={checks_ok}/8 F1={trial['macro_f1']:.4f} "
                f"recE={per_c[EARLY]['tp']}/{by_c[EARLY]['photos']} "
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

    weights_path = DEST / f"{name}.safetensors"
    save_file(best_state, str(weights_path))
    write_prediction_receipt(DEST / f"{name}-val.json", val_rows, best_logits["VAL_DEC"], best["temperature"], best["threshold"])
    write_prediction_receipt(DEST / f"{name}-field84.json", f84_rows, f84_logits, best["temperature"], best["threshold"])

    return {
        "arm": name,
        "architecture": "efficientnet_b0",
        "config": cfg,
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
        ("08-efficientnet_b0", RUN08, "efficientnet_b0-", []),
        ("09-efficientnet_b0", RUN09, "efficientnet_b0-", []),
        ("10-effb0_bal_130", DEST, "effb0_bal_130-", [("eval_040", 0.40)]),
        ("10-effb0_bal_125", DEST, "effb0_bal_125-", [("eval_040", 0.40)]),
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
        policies = [("original", val["threshold"])]
        for lbl, t in extras:
            if not any(abs(et - t) < 1e-9 for _, et in policies):
                policies.append((lbl, t))

        arm_data = {
            "temperature": val["temperature"],
            "original_threshold": val["threshold"],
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
    csv_path = Path("docs/evidence/INCREMENTO-4-V1.5.0-RUN10-POR-FUENTE.csv")
    with csv_path.open("w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow([
            "modelo", "politica", "umbral", "panel", "fuente", "etiqueta", "fotos", "bloques",
            "publica_temprano", "publica_tardio", "abstencion_clase_rechazo", "abstencion_confianza",
        ])
        w.writerows(by_source)

    print("\n================ RUN-10 SUMMARY ================", flush=True)
    for arm, ad in evidence.items():
        print(f"*** {arm} (temp={ad['temperature']}, orig={ad['original_threshold']}) ***")
        for pol, res in ad["results"].items():
            for panel in ("val", "field84"):
                m = res[panel]
                mat = m["matrix"]
                print(
                    f"  {pol:10s} | {panel:7s} | F1={m['f1_macro']:.4f} | "
                    f"recE={mat[EARLY][0]}/{sum(mat[EARLY])} ({m['recall'][0]:.3f}) | "
                    f"recL={mat[LATE][1]}/{sum(mat[LATE])} ({m['recall'][1]:.3f}) | "
                    f"cov={m['coverage'][0]}/{m['coverage'][1]} | "
                    f"selErr={m['selective_errors'][0]}/{m['selective_errors'][1]} | "
                    f"fH={m['false_healthy']}/{sum(mat[HEALTHY])} | "
                    f"fO={m['false_other']}/{sum(mat[OTHER])} | abs={m['abstentions']}"
                )


def run():
    if digest(RUN05 / "results.json") != REF_RUN05_RESULTS_SHA256:
        raise ValueError("Historical run-05 results.json changed")
    if DEST.exists():
        raise FileExistsError(f"Output directory already exists: {DEST}")
    DEST.mkdir(mode=0o700)

    train_rows = read("run-09/TRAIN.json")
    cal_rows = read("run-05-heldout/VAL_CAL.json")
    val_rows = read("run-05-heldout/VAL_DEC.json")
    f84_rows = read(CHALLENGE)

    write(DEST / "plan.json", {
        "train_manifest_sha256": digest(RUN09 / "TRAIN.json"),
        "val_cal_sha256": digest(RUN05 / "VAL_CAL.json"),
        "val_dec_sha256": digest(RUN05 / "VAL_DEC.json"),
        "field84_sha256": digest(ROOT / CHALLENGE),
        "reference_run05_results_sha256": digest(RUN05 / "results.json"),
        "arms": ARMS,
        "g2_credit": False,
        "production_authorized": False,
    })

    print(f"Loading run-09 TRAIN ({len(train_rows)} imgs) and immutable VAL folds...", flush=True)
    r09_photos = RUN09 / "photos"
    train_pils = []
    for row in train_rows:
        p = resolve_r09_photo(row, r09_photos)
        rgb, _ = decode_image_to_rgb(p.read_bytes(), SPEC)
        rgb.thumbnail((384, 384), Image.Resampling.BILINEAR)
        train_pils.append(rgb)
    train_targets = torch.tensor([TECHNICAL_CLASSES.index(r["stratum_code"]) for r in train_rows])

    def load_val(rows):
        return torch.stack([
            field_tensor(resolve_r09_photo(r, r09_photos).read_bytes(), "VAL", ASPECT_FIT)
            for r in rows
        ])

    cal_tensors = load_val(cal_rows)
    val_tensors = load_val(val_rows)
    f84_tensors = load_val(f84_rows)
    aug_fn = build_r09_augment()

    arm_results = {}
    for cfg in ARMS:
        print(f"\n=== Training {cfg['name']} ===", flush=True)
        arm_results[cfg["name"]] = train_arm(
            cfg, train_rows, train_pils, train_targets,
            cal_rows, cal_tensors, val_rows, val_tensors,
            f84_rows, f84_tensors, aug_fn,
        )

    winner = max(arm_results, key=lambda k: val_rank(arm_results[k]["selected"]))
    write(DEST / "results.json", {
        "winner_development": winner,
        "arms": arm_results,
        "g2_credit": False,
        "production_authorized": False,
    })
    print(f"\nRun-10 development winner on VAL_DEC: {winner}", flush=True)
    write_comparison({"val": val_rows, "field84": f84_rows})


if __name__ == "__main__":
    torch.set_num_threads(8)
    run()
