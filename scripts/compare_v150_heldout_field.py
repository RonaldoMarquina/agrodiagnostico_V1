"""Paired development comparison withholding the entire Le Rheu field."""
from collections import defaultdict
from hashlib import sha256
import torch
from safetensors.torch import save_file
from audit_v150_cajamarca_errors import ROOT, INRAE, GHANA, read, photo, write, digest
from run_v150_field_experiment import (
    ASPECT_FIT, DIRECT_RESIZE, SEED, INITIAL_WEIGHTS, TECHNICAL_CLASSES, field_tensor,
    fit_candidate, val_rank, write_prediction_receipt, val_report, score,
)
from agro_ml.v142_transfer import build_pretrained_model

OUT = ROOT / "run-05-heldout"
CAJA = "10.17632/kh8xjh2zyh.1"


def assemble():
    frozen = {
        "run-04/TRAIN.json": "a9a2a8ba26440d2ae8b2530f79151faaedaf07e93a8c450f6c35c008f8aae15b",
        "run-04/VAL_CAL.json": "f22f22130bf1de0bb513129842bff4ec82979427e08b62ed497b5e7e2ffa0168",
        "run-04/VAL_DEC.json": "f8fc313f08463fe32061b9bc32bd24bbb3e7daa8fa158f4bbd539ee07cfeff47",
        "run-04-external/manifest.json": "77d7d66dc21171b7044d2fa46390bc46f764eea2ec5224168864dbe38f39ae3c",
        "field-val-comparison/frozen-val/VAL.json": "79c585e4600fc2cd52eb20bf6f4bd06f267ccc519b61503952bc0fab2f4cb4a3",
    }
    for name, expected in frozen.items():
        if digest(ROOT / name) != expected:
            raise ValueError(f"Historical manifest changed: {name}")
    train4 = read("run-04/TRAIN.json")
    held = {INRAE, GHANA}
    train = [row for row in train4 if row["source"] not in held]
    val = read("run-04/VAL_DEC.json")
    cal = read("run-04/VAL_CAL.json")
    pools = defaultdict(list)
    for row in train4 + read("run-04-external/manifest.json"):
        if row["source"] in held | {CAJA}:
            pools[row["source"], row["stratum_code"]].append(row)
    # Cap the two larger sources before looking at predictions. INRAE has only nine days.
    for (source, _), rows in sorted(pools.items()):
        rows.sort(key=lambda r: sha256(("field05"+r["sha256"]).encode()).digest())
        for row in rows[:len(rows) if source == INRAE else 30]:
            val.append(row | {"split": "VAL_DEC", "split_group": source+"-ENTIRE-CAMPAIGN"})
    controls = train + cal
    keys = {r["sha256"] for r in controls}
    groups = {r["split_group"] for r in controls}
    visuals = [int(r["dhash"],16) for r in controls]
    for row in val:
        if (row["sha256"] in keys or row["split_group"] in groups or
                any((int(row["dhash"],16)^v).bit_count()<=6 for v in visuals)):
            raise ValueError("Known overlap in field VAL")
        keys.add(row["sha256"])
    return {"TRAIN": train, "VAL_CAL": cal, "VAL_DEC": val}


def tensors(rows, split, recipe):
    return torch.stack([field_tensor(photo(row).read_bytes(), split, recipe) for row in rows])


def run():
    folds = assemble()
    output = OUT
    output.mkdir(mode=0o700)
    for split, rows in folds.items():
        write(output / (split+".json"), rows)
    checkpoint = ROOT / "base/mobilenet_v3_small-047dcff4.pth"
    if digest(checkpoint) != INITIAL_WEIGHTS:
        raise ValueError("ImageNet mismatch")
    challenge = read("field-val-comparison/frozen-val/VAL.json")
    write(output / "plan.json", {
        "folds": {s:digest(output / (s+".json")) for s in folds},
        "seed": SEED, "epochs": 6, "recipes": [DIRECT_RESIZE, ASPECT_FIT],
        "difference": "geometry only, no added scale or light augmentation",
        "train": "80 exposures per class, per source and capture block, identical flips",
        "selection": "VAL_CAL NLL temperature, VAL_DEC val_rank. Field84 descriptive only.",
        "excluded_sources_train": [INRAE, GHANA, CAJA], "g2_credit":False,
        "initial_sha256": INITIAL_WEIGHTS,
        "scope": "PRIVATE_ACADEMIC_DEVELOPMENT", "production_authorized":False,
    })
    initial = torch.load(checkpoint, map_location="cpu", weights_only=True)
    reports = {}
    for recipe in [DIRECT_RESIZE, ASPECT_FIT]:
        parts = {split:(rows, tensors(rows, "TRAIN" if split=="TRAIN" else "VAL", recipe),
                        torch.tensor([TECHNICAL_CLASSES.index(r["stratum_code"]) for r in rows]))
                 for split,rows in folds.items()}
        best, state, history, logits = fit_candidate("base",parts,initial,6,paired=True)
        weights = output / (recipe+".safetensors")
        save_file(state,str(weights))
        model = build_pretrained_model(initial, seed=SEED)
        model.load_state_dict(state)
        scores = score(model,tensors(challenge,"VAL",recipe))
        args = best["temperature"], best["threshold"]
        write_prediction_receipt(output/(recipe+"-val.json"),folds["VAL_DEC"],logits["VAL_DEC"],*args)
        write_prediction_receipt(output/(recipe+"-field84.json"),challenge,scores,*args)
        reports[recipe] = {"selected":best,"epochs":history,"weights_sha256":digest(weights),
                           "field84":val_report(challenge,scores,*args)}
        del parts
    winner = max(reports,key=lambda recipe:val_rank(reports[recipe]["selected"]))
    write(output / "results.json", {"winner_development":winner,"reports":reports,"production_authorized":False})


if __name__ == "__main__":
    torch.set_num_threads(4)
    torch.use_deterministic_algorithms(True)
    run()
