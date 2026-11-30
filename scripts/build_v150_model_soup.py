"""Reproducibly build and evaluate a single-checkpoint EfficientNet-B0 Model Soup (run-08 + run-09)."""
import hashlib
import json
from pathlib import Path

from safetensors.torch import load_file, save_file
import torch
from torchvision import models

from agro_ml.v141_training import TECHNICAL_CLASSES, choose_temperature
from audit_v150_cajamarca_errors import ROOT, digest, read, write
from run_v150_field_experiment import (
    ASPECT_FIT, THRESHOLDS, field_tensor, score, val_rank, val_report, write_prediction_receipt,
)
from train_v150_run08 import CHALLENGE, benchmark_cpu_inference
from train_v150_run09 import resolve_r09_photo

DEST = ROOT / "run-10-soup"
R08_WEIGHTS = ROOT / "run-08/efficientnet_b0.safetensors"
R09_WEIGHTS = ROOT / "run-09/efficientnet_b0.safetensors"
R08_SHA = "7758e44123f8bc1aa4ae5791563473dc59164c05c10d821b6bab15815015595e"
R09_SHA = "3584b88837a6447f33be79b3dc88780fa93718c6a54e9c06590e48c486f90ed2"
ALPHAS = (0.35, 0.75)


def make_soup(state_a: dict, state_b: dict, alpha: float) -> dict:
    soup = {}
    for k in state_a:
        if state_a[k].is_floating_point():
            soup[k] = (alpha * state_a[k] + (1.0 - alpha) * state_b[k]).contiguous()
        else:
            soup[k] = state_b[k].clone().contiguous()
    return soup


def run():
    if digest(R08_WEIGHTS) != R08_SHA or digest(R09_WEIGHTS) != R09_SHA:
        raise ValueError("Source EfficientNet-B0 checkpoints changed")
    DEST.mkdir(mode=0o700, exist_ok=True)
    s8, s9 = load_file(str(R08_WEIGHTS)), load_file(str(R09_WEIGHTS))

    cal_rows = read("run-05-heldout/VAL_CAL.json")
    val_rows = read("run-05-heldout/VAL_DEC.json")
    f84_rows = read(CHALLENGE)
    r09_photos = ROOT / "run-09/photos"

    def load_t(rows):
        return torch.stack([
            field_tensor(resolve_r09_photo(r, r09_photos).read_bytes(), "VAL", ASPECT_FIT)
            for r in rows
        ])

    cal_t, val_t, f84_t = load_t(cal_rows), load_t(val_rows), load_t(f84_rows)
    model = models.efficientnet_b0(weights=None)
    model.classifier[-1] = torch.nn.Linear(model.classifier[-1].in_features, len(TECHNICAL_CLASSES))
    model.eval()

    results = {}
    for alpha in ALPHAS:
        tag = f"soup_a{int(round(alpha * 100)):02d}"
        soup = make_soup(s8, s9, alpha)
        wpath = DEST / f"{tag}.safetensors"
        save_file(soup, str(wpath))
        model.load_state_dict(soup, strict=True)
        cal_l = score(model, cal_t)
        val_l = score(model, val_t)
        f84_l = score(model, f84_t)
        temp = choose_temperature(cal_rows, cal_l)
        best = max((val_report(val_rows, val_l, temp, thr) for thr in THRESHOLDS), key=val_rank)
        f84_rep = val_report(f84_rows, f84_l, temp, best["threshold"])
        lat = benchmark_cpu_inference(model, val_t)
        write_prediction_receipt(DEST / f"{tag}-val.json", val_rows, val_l, temp, best["threshold"])
        write_prediction_receipt(DEST / f"{tag}-field84.json", f84_rows, f84_l, temp, best["threshold"])
        results[tag] = {
            "alpha_run08": alpha,
            "alpha_run09": round(1.0 - alpha, 2),
            "weights_sha256": digest(wpath),
            "temperature": temp,
            "threshold": best["threshold"],
            "checks_passed": sum(best["reference_checks"].values()),
            "val_dec": best,
            "field84": f84_rep,
            "cpu_latency": lat,
        }
        print(
            f"{tag} | ok={results[tag]['checks_passed']}/8 | VAL F1={best['macro_f1']:.4f} | "
            f"F84 F1={f84_rep['macro_f1']:.4f} | lat={lat['median_ms']}ms | sha={results[tag]['weights_sha256'][:16]}",
            flush=True,
        )

    write(DEST / "results.json", {
        "sources": {"run08": R08_SHA, "run09": R09_SHA},
        "soups": results,
        "g2_credit": False,
        "production_authorized": False,
    })


if __name__ == "__main__":
    torch.set_num_threads(4)
    run()
