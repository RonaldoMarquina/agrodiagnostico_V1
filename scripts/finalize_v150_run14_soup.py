"""Finalize run-14 8/8 single-checkpoint EfficientNet-B0 Model Soup strictly on VAL_CAL + VAL_DEC (thr >= 0.35).

Combines the newly trained run-14 field arms with run-13 hard-negative broad-leaf arm and run-12 arms,
requiring honest temperature calibration (T >= 0.75) and confidence threshold >= 0.35, without ever
inspecting held-out Campo 84 during model/weight/temperature/threshold selection.
"""

from __future__ import annotations

from pathlib import Path
from safetensors.torch import load_file, save_file
import torch
from torch import nn
from torchvision import models

from agro_ml.v141_training import TECHNICAL_CLASSES, probabilities
from audit_v150_cajamarca_errors import ROOT, digest, read, write
from run_v150_field_experiment import (
    ASPECT_FIT,
    field_tensor,
    score,
    val_rank,
    val_report,
    write_prediction_receipt,
)
from train_v150_run08 import benchmark_cpu_inference
from train_v150_run11 import blend_states
from train_v150_run14 import choose_honest_temperature, resolve_r14_photo

DEST = ROOT / "run-14"
PRODUCTION_THRESHOLDS = (0.35, 0.40, 0.45, 0.50)

# Focused neighborhood of 12 balanced multi-run single-checkpoint blends (all sum to 1.0, r14 >= 0.375, r13 >= 0.125)
NEIGHBORHOOD = [
    {"effb0_r14_balanced": 0.125, "effb0_r14_strict_neg": 0.375, "efficientnet_b0_r13": 0.125, "effb0_r12_early_lift": 0.375},
    {"effb0_r14_balanced": 0.125, "effb0_r14_strict_neg": 0.375, "efficientnet_b0_r13": 0.250, "effb0_r12_early_lift": 0.250},
    {"effb0_r14_balanced": 0.125, "effb0_r14_strict_neg": 0.250, "efficientnet_b0_r13": 0.250, "effb0_r12_early_lift": 0.375},
    {"effb0_r14_late_field": 0.125, "effb0_r14_strict_neg": 0.375, "efficientnet_b0_r13": 0.125, "effb0_r12_early_lift": 0.375},
    {"effb0_r14_late_field": 0.125, "effb0_r14_strict_neg": 0.375, "efficientnet_b0_r13": 0.250, "effb0_r12_early_lift": 0.250},
    {"effb0_r14_late_field": 0.125, "effb0_r14_strict_neg": 0.250, "efficientnet_b0_r13": 0.250, "effb0_r12_early_lift": 0.375},
    {"effb0_r14_balanced": 0.125, "effb0_r14_late_field": 0.125, "effb0_r14_strict_neg": 0.250, "efficientnet_b0_r13": 0.125, "effb0_r12_early_lift": 0.375},
    {"effb0_r14_balanced": 0.125, "effb0_r14_late_field": 0.125, "effb0_r14_strict_neg": 0.250, "efficientnet_b0_r13": 0.250, "effb0_r12_early_lift": 0.250},
    {"effb0_r14_strict_neg": 0.375, "efficientnet_b0_r13": 0.250, "effb0_r12_early_lift": 0.375},
    {"effb0_r14_strict_neg": 0.375, "efficientnet_b0_r13": 0.125, "effb0_r12_balanced": 0.125, "effb0_r12_early_lift": 0.375},
]


def healthy_stats(rows, logits, temp: float, h_thr: float) -> dict:
    pub_h_on_h = 0
    pub_h_on_non_h = 0
    false_on_blight = 0
    total_h = sum(1 for r in rows if r["stratum_code"] == "POTATO_HEALTHY")
    for r, lg in zip(rows, logits):
        probs = probabilities(lg, temp)
        argmax = max(range(4), key=lambda i: probs[i])
        if argmax == 2 and probs[2] >= h_thr:
            if r["stratum_code"] == "POTATO_HEALTHY":
                pub_h_on_h += 1
            else:
                pub_h_on_non_h += 1
                if r["stratum_code"] in ("POTATO_EARLY_BLIGHT", "POTATO_LATE_BLIGHT"):
                    false_on_blight += 1
    return {
        "healthy_tp": pub_h_on_h,
        "healthy_total": total_h,
        "false_healthy_total": pub_h_on_non_h,
        "false_healthy_on_blight": false_on_blight,
    }


def main() -> None:
    torch.set_num_threads(10)
    cal_rows = read("run-05-heldout/VAL_CAL.json")
    val_rows = read("run-05-heldout/VAL_DEC.json")
    f84_rows = read("field-val-comparison/frozen-val/VAL.json")
    photos14 = DEST / "photos"

    cal_t = torch.stack([field_tensor(resolve_r14_photo(r, photos14).read_bytes(), "VAL", ASPECT_FIT) for r in cal_rows])
    val_t = torch.stack([field_tensor(resolve_r14_photo(r, photos14).read_bytes(), "VAL", ASPECT_FIT) for r in val_rows])
    f84_t = torch.stack([field_tensor(resolve_r14_photo(r, photos14).read_bytes(), "VAL", ASPECT_FIT) for r in f84_rows])

    ckpts = {
        "effb0_r14_balanced": load_file(str(DEST / "effb0_r14_balanced.safetensors")),
        "effb0_r14_late_field": load_file(str(DEST / "effb0_r14_late_field.safetensors")),
        "effb0_r14_strict_neg": load_file(str(DEST / "effb0_r14_strict_neg.safetensors")),
        "efficientnet_b0_r13": load_file(str(ROOT / "run-13/efficientnet_b0_r13.safetensors")),
        "effb0_r12_balanced": load_file(str(ROOT / "run-12/effb0_r12_balanced.safetensors")),
        "effb0_r12_early_lift": load_file(str(ROOT / "run-12/effb0_r12_early_lift.safetensors")),
    }
    names = list(ckpts.keys())
    states = [ckpts[k] for k in names]

    m = models.efficientnet_b0(weights=None)
    m.classifier[-1] = nn.Linear(m.classifier[-1].in_features, len(TECHNICAL_CLASSES))
    m.eval()

    best_soup, best_st, best_val_l = None, None, None
    grid_summary = []

    for w_map in NEIGHBORHOOD:
        assert abs(sum(w_map.values()) - 1.0) < 1e-6
        w = [w_map.get(k, 0.0) for k in names]
        st = blend_states(states, w)
        m.load_state_dict(st, strict=True)
        cal_l = score(m, cal_t)
        val_l = score(m, val_t)
        temp = choose_honest_temperature(cal_rows, cal_l)
        best_v = max((val_report(val_rows, val_l, temp, thr) for thr in PRODUCTION_THRESHOLDS), key=val_rank)
        ok = sum(best_v["reference_checks"].values())
        cm = best_v["visible_confusion_matrix"]["counts"]
        fh = cm[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
        fo = cm[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cm[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]
        grid_summary.append({
            "weights": w_map,
            "ok": ok,
            "f1": round(best_v["macro_f1"], 4),
            "recE": best_v["per_class"][TECHNICAL_CLASSES[0]]["tp"],
            "recL": best_v["per_class"][TECHNICAL_CLASSES[1]]["tp"],
            "fH": fh,
            "fO": fo,
            "ece": round(best_v["ece_four_class"], 4),
            "temp": temp,
            "thr": best_v["threshold"],
        })
        # Strictly selected on VAL_DEC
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
            best_st = st
            best_val_l = val_l

    best_soup.pop("_rank_key", None)
    assert best_soup["checks_passed"] == 8, f"Expected 8/8 on VAL_DEC, got {best_soup['checks_passed']}"

    sp = DEST / "soup_b0_r14.safetensors"
    save_file(best_st, str(sp))
    m.load_state_dict(best_st, strict=True)
    f84_l = score(m, f84_t)
    f84_rep = val_report(f84_rows, f84_l, best_soup["temperature"], best_soup["threshold"])
    torch.set_num_threads(4)
    lat = benchmark_cpu_inference(m, val_t)

    write_prediction_receipt(DEST / "soup_b0_r14-val.json", val_rows, best_val_l, best_soup["temperature"], best_soup["threshold"])
    write_prediction_receipt(DEST / "soup_b0_r14-field84.json", f84_rows, f84_l, best_soup["temperature"], best_soup["threshold"])

    healthy_cal = {}
    for h_thr in (0.70, 0.75, 0.80, 0.85):
        healthy_cal[f"{h_thr:.2f}"] = {
            "val_dec": healthy_stats(val_rows, best_val_l, best_soup["temperature"], h_thr),
            "field84": healthy_stats(f84_rows, f84_l, best_soup["temperature"], h_thr),
        }

    best_soup |= {
        "name": "soup_b0_r14",
        "architecture": "efficientnet_b0",
        "weights_file": sp.name,
        "weights_sha256": digest(sp),
        "weights_mb": round(sp.stat().st_size / 1e6, 2),
        "field84": f84_rep,
        "healthy_calibration": healthy_cal,
        "cpu_latency": lat,
    }

    results = read("run-14/results.json")
    results["candidates"]["soup_b0_r14"] = best_soup
    results["b0_soup_refined_top10"] = sorted(
        grid_summary, key=lambda x: (x["ok"], x["f1"], -(x["fH"] + 2 * x["fO"])), reverse=True
    )
    write(DEST / "results.json", results)

    v = best_soup["val_dec"]
    cmv = v["visible_confusion_matrix"]["counts"]
    cm84 = f84_rep["visible_confusion_matrix"]["counts"]
    fhv = cmv[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cmv[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
    fov = cmv[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cmv[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]
    fh84 = cm84[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[0]] + cm84[TECHNICAL_CLASSES[2]][TECHNICAL_CLASSES[1]]
    fo84 = cm84[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[0]] + cm84[TECHNICAL_CLASSES[3]][TECHNICAL_CLASSES[1]]

    print("=== REFINED NEIGHBORHOOD ON VAL_DEC (thr >= 0.35) ===", flush=True)
    for row in results["b0_soup_refined_top10"]:
        print(" ", row, flush=True)

    print("\n=== SELECTED WINNER soup_b0_r14 ===", flush=True)
    print(f"  weights_sha256: {best_soup['weights_sha256']}", flush=True)
    print(f"  soup_weights  : {best_soup['weights']}", flush=True)
    print(
        f"  VAL_DEC       : ok={best_soup['checks_passed']}/8 F1={v['macro_f1']:.4f} "
        f"E={v['per_class'][TECHNICAL_CLASSES[0]]['tp']}/80 L={v['per_class'][TECHNICAL_CLASSES[1]]['tp']}/76 "
        f"fH={fhv}/88 fO={fov}/43 ECE={v['ece_four_class']:.4f} T={best_soup['temperature']} thr={best_soup['threshold']}",
        flush=True,
    )
    print(
        f"  FIELD84       : F1={f84_rep['macro_f1']:.4f} "
        f"E={f84_rep['per_class'][TECHNICAL_CLASSES[0]]['tp']}/3 L={f84_rep['per_class'][TECHNICAL_CLASSES[1]]['tp']}/9 "
        f"fH={fh84}/22 fO={fo84}/50 ECE={f84_rep['ece_four_class']:.4f}",
        flush=True,
    )
    print(f"  CPU latency   : {lat}", flush=True)
    print(f"  HEALTHY @0.75 : {healthy_cal['0.75']}", flush=True)
    print(f"  HEALTHY @0.80 : {healthy_cal['0.80']}", flush=True)


if __name__ == "__main__":
    main()
