"""Compare run-05 proportional (ref 0.45) against run-07 on identical VAL_DEC and Field84 panels."""
from collections import defaultdict
import csv
from hashlib import sha256
import json
from pathlib import Path

from report_v150_rejection import (
    CLASSES, EARLY, HEALTHY, LATE, OTHER, OUTPUTS, choose, matrix, metrics, read, replay,
)

ROOT = Path(".local/ml-v1.5.0-experiment")
RUN05 = ROOT / "run-05-heldout"
RUN07 = ROOT / "run-07"
REF_RUN05_RESULTS_SHA256 = "1c615a3122041ce382eb8f6711f0f9a4e1797f4897cfd47fc0aa9116fd757f9c"


def evaluate_arm(name, directory, prefix, manifest, reference_recalls, extra_thresholds=()):
    panels = {p: read(directory / f"{prefix}{p}.json") for p in manifest}
    for p, data in panels.items():
        expected = [(r["sha256"], r["stratum_code"], r["split_group"]) for r in manifest[p]]
        if [(r["sha256"], r["truth"], r["split_group"]) for r in data["predictions"]] != expected:
            raise ValueError(f"Receipt and validation fold differ for {name}/{p}")
        for pred in data["predictions"]:
            if replay(pred, data["threshold"]) != (pred["abstention_cause"] or pred["visible"]):
                raise ValueError(f"Stored decision cannot be reproduced for {name}/{p}")

    val = panels["val"]
    curve = [(i / 20, metrics(matrix(val["predictions"], i / 20))) for i in range(5, 20)]
    selected = choose(curve, reference_recalls)

    policies = [("original", val["threshold"])]
    for label, thr in extra_thresholds:
        policies.append((label, thr))
    if selected is not None and not any(abs(t - selected) < 1e-9 for _, t in policies):
        policies.append(("constrained", selected))

    arm_data = {
        "temperature": val["temperature"],
        "original_threshold": val["threshold"],
        "selected_constrained_threshold": selected,
        "curve_val": curve,
        "results": {},
        "receipt_sha256": {
            p: sha256((directory / f"{prefix}{p}.json").read_bytes()).hexdigest()
            for p in panels
        },
    }
    by_source = []
    for policy, thr in policies:
        result = {}
        for panel, receipt in panels.items():
            preds = receipt["predictions"]
            result[panel] = metrics(matrix(preds, thr))
            groups = defaultdict(list)
            for row, decision in zip(manifest[panel], preds):
                groups[(row["source"], decision["truth"])].append(decision)
            for (source, truth), items in sorted(groups.items()):
                row = matrix(items, thr)[truth]
                by_source.append([
                    name, policy, thr, panel, source, truth,
                    len(items), len({i["split_group"] for i in items}),
                    *[row[k] for k in OUTPUTS],
                ])
        arm_data["results"][policy] = result
    return arm_data, by_source


def run():
    actual_r05_sha = sha256((RUN05 / "results.json").read_bytes()).hexdigest()
    if actual_r05_sha != REF_RUN05_RESULTS_SHA256:
        raise ValueError("Historical run-05 results.json changed")

    manifest = {
        "val": read(RUN05 / "VAL_DEC.json"),
        "field84": read(ROOT / "field-val-comparison/frozen-val/VAL.json"),
    }
    # Verify run-07 VAL_DEC matches run-05 VAL_DEC byte-for-byte
    if sha256((RUN07 / "VAL_DEC.json").read_bytes()).hexdigest() != sha256((RUN05 / "VAL_DEC.json").read_bytes()).hexdigest():
        raise ValueError("run-07 VAL_DEC differs from run-05 VAL_DEC")

    # Reference recalls: run-05 proportional at exploratory threshold 0.45 (54/80 early, 56/76 late)
    ref_recalls = [54 / 80, 56 / 76]
    evidence, by_source = {}, []
    for arm, directory, prefix, extras in [
        ("05-aspect", RUN05, "ASPECT_FIT_224_NEUTRAL_PAD-", [("ref_045", 0.45)]),
        ("07-aspect", RUN07, "", [("eval_045", 0.45)]),
    ]:
        arm_data, rows = evaluate_arm(arm, directory, prefix, manifest, ref_recalls, extras)
        evidence[arm] = arm_data
        by_source.extend(rows)

    (RUN07 / "policy-comparison.json").write_text(json.dumps(evidence, indent=2) + "\n")
    csv_path = Path("docs/evidence/INCREMENTO-4-V1.5.0-RUN07-POR-FUENTE.csv")
    with csv_path.open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow([
            "modelo", "politica", "umbral", "panel", "fuente", "etiqueta", "fotos", "bloques",
            "publica_temprano", "publica_tardio", "abstencion_clase_rechazo", "abstencion_confianza",
        ])
        writer.writerows(by_source)

    # Print concise summary table
    for arm in ("05-aspect", "07-aspect"):
        ad = evidence[arm]
        print(f"=== {arm} (temp={ad['temperature']}, orig_thr={ad['original_threshold']}, constrained_thr={ad['selected_constrained_threshold']}) ===")
        for pol, res in ad["results"].items():
            for panel in ("val", "field84"):
                m = res[panel]
                r0, r1 = m["recall"]
                mat = m["matrix"]
                print(
                    f"  {pol:12s} | {panel:7s} | F1={m['f1_macro']:.4f} | "
                    f"recE={mat[EARLY][0]}/{sum(mat[EARLY])} ({r0:.3f}) | "
                    f"recL={mat[LATE][1]}/{sum(mat[LATE])} ({r1:.3f}) | "
                    f"cov={m['coverage'][0]}/{m['coverage'][1]} | "
                    f"selErr={m['selective_errors'][0]}/{m['selective_errors'][1]} | "
                    f"fH={m['false_healthy']}/{sum(mat[HEALTHY])} | "
                    f"fO={m['false_other']}/{sum(mat[OTHER])} | "
                    f"abs={m['abstentions']}"
                )


if __name__ == "__main__":
    run()
