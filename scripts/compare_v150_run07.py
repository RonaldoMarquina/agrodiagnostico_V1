"""Reproduce run-07 TRAIN expansion and development comparison against immutable run-05 folds."""
from collections import Counter, defaultdict
import hashlib
import io
import json
from math import asin, cos, isfinite, radians, sin, sqrt
from pathlib import Path
import zipfile

from PIL import Image, ImageOps
from safetensors.torch import save_file
import torch

from agro_ml.v142_transfer import build_pretrained_model
from audit_v150_cajamarca_errors import ROOT, digest, photo, read, write
from compare_v150_heldout_field import assemble, tensors
from compare_v150_rejection import verify_folds
from evaluate_v150_cajamarca import dhash
from run_v150_field_experiment import (
    ASPECT_FIT, INITIAL_WEIGHTS, SEED, SPEC, TECHNICAL_CLASSES,
    decode_image_to_rgb, field_tensor, fit_candidate, score, write_prediction_receipt,
)

DEST = ROOT / "run-07"
PREP = ROOT / "run-07-prep"
AUDIT = PREP / "audit"
CHALLENGE = "field-val-comparison/frozen-val/VAL.json"
TZ = "10.5281/zenodo.8286529"
VOLOS = "10.5281/zenodo.18323649"
INAT_HEALTHY = "iNaturalist:2026-11-28:potato-healthy-field"
INAT_EARLY = "iNaturalist:potato-field-Alternaria"

# Visually screened selections (see contact sheets under run-07-prep/audit/):
VOLOS_PURE_HEALTHY_STEMS = {
    "IMG_001", "IMG_002", "IMG_005", "IMG_006", "IMG_007", "IMG_008",
    "IMG_009", "IMG_010", "IMG_011", "IMG_012", "IMG_016", "IMG_017",
    "IMG_018", "IMG_019", "IMG_020", "IMG_021", "IMG_022",
}
INAT_EARLY_ADMIT_IDS = {
    "iNat:757101333", "iNat:757101339", "iNat:751723803",
    "iNat:581664176", "iNat:447893980", "iNat:99326959",
}
INAT_HEALTHY_ADMIT_IDS = {
    # Sheet 1 (13 whole-plant / outdoor healthy potato foliage photos)
    "iNat:766558081", "iNat:763969214", "iNat:755805329", "iNat:752437859",
    "iNat:734526899", "iNat:730821134", "iNat:725595169", "iNat:717671885",
    "iNat:718769690", "iNat:714862984", "iNat:713285805", "iNat:702415813",
    "iNat:696546838",
    # Sheet 2 (9 whole-plant / outdoor healthy potato foliage photos)
    "iNat:689696799", "iNat:689406595", "iNat:703505366", "iNat:675675622",
    "iNat:673890413", "iNat:665664557", "iNat:657328043", "iNat:650628785",
    "iNat:633934466",
}
TZ_VISUAL_DUP_INDICES = {13, 14, 19, 22, 32, 37, 54, 60, 64, 76}


def near(a, b):
    if not a or not b or not all(map(isfinite, [*a, *b])):
        return False
    x, y = map(radians, a)
    u, v = map(radians, b)
    hav = sin((x - u) / 2) ** 2 + cos(x) * cos(u) * sin((y - v) / 2) ** 2
    return 12742 * asin(sqrt(hav)) <= 1.0


def parse_gps(gps_ifd):
    if not gps_ifd or 2 not in gps_ifd or 4 not in gps_ifd:
        return None
    def conv(v):
        return float(v[0]) + float(v[1]) / 60.0 + float(v[2]) / 3600.0
    lat = conv(gps_ifd[2]) * (-1 if gps_ifd.get(1) == "S" else 1)
    lon = conv(gps_ifd[4]) * (-1 if gps_ifd.get(3) == "W" else 1)
    return [lat, lon]


def framing_metrics(rgb: Image.Image) -> dict:
    small = rgb.resize((96, 96))
    px = list(small.get_flattened_data())
    n = len(px)
    green = sum(1 for r, g, b in px if g > r * 1.05 and g > b * 1.05 and g > 40) / n
    border = [px[y * 96 + x] for y in range(96) for x in range(96)
              if y < 12 or y >= 84 or x < 12 or x >= 84]
    bg = sum(1 for r, g, b in border if g > r * 1.05 and g > b * 1.05 and g > 40) / len(border)
    w, h = rgb.size
    return {
        "aspect_ratio": round(max(w, h) / min(w, h), 3),
        "green_frac": round(green, 3),
        "border_green": round(bg, 3),
    }


def resolve_photo(row: dict, local_photos: Path) -> Path:
    for ext in (".png", ".jpg"):
        candidate = local_photos / f"{row['sha256']}{ext}"
        if candidate.is_file():
            return candidate
    return photo(row)


def build_additions(folds: dict, challenge: list, local_photos: Path):
    controls = [r for rows in folds.values() for r in rows] + challenge
    known_shas = {r["sha256"] for r in controls}
    known_dhashes = [int(r["dhash"], 16) for r in controls]
    val_groups = {r["split_group"] for r in folds["VAL_CAL"] + folds["VAL_DEC"] + challenge}

    # Verify zero overlap against Lemberge reserve too
    lemberge_shas = set()
    for name in ("Alternaria_2019-manifest.json", "Alternaria_2022-manifest.json"):
        p = ROOT / "reserve-lemberge" / name
        if p.is_file():
            data = json.loads(p.read_bytes())
            rows_l = data if isinstance(data, list) else data.get("rows", [])
            lemberge_shas.update(r["sha256"] for r in rows_l if "sha256" in r)

    # Existing Tanzania capture metadata for block/GPS linking
    by_sha_tz = {r["sha256"]: r for r in controls if r["source"] == TZ}
    tz_capture = []
    for cls in TECHNICAL_CLASSES[:3]:
        for meta in read(f"development-v1/tz-{cls}.json")["rows"]:
            if meta["sha256"] in by_sha_tz:
                tz_capture.append({
                    "day": meta["capture_date"],
                    "geo": meta.get("geo"),
                    "group": by_sha_tz[meta["sha256"]]["split_group"],
                })
    tz_template = next(
        r for r in folds["TRAIN"] if r["source"] == TZ and r["stratum_code"] == TECHNICAL_CLASSES[0]
    )

    additions, ledger = [], []

    def try_admit(row: dict, raw_bytes: bytes | None, ext: str, reason: str | None):
        nonlocal additions, ledger
        if reason is None and raw_bytes is not None:
            actual_sha = hashlib.sha256(raw_bytes).hexdigest()
            if actual_sha != row["sha256"]:
                raise ValueError(f"SHA-256 mismatch for {row['image_id']}")
            rgb, decode_meta = decode_image_to_rgb(raw_bytes, SPEC)
            dh = dhash(rgb)
            dh_int = int(dh, 16)
            if row["sha256"] in known_shas or row["sha256"] in lemberge_shas:
                reason = "DUPLICATE_OR_RESERVED_SHA256"
            elif any((dh_int ^ h).bit_count() <= 6 for h in known_dhashes):
                reason = "VISUALLY_SIMILAR_TO_EXISTING"
            elif row["split_group"] in val_groups:
                reason = "HELD_VALIDATION_GROUP"
            if reason is None:
                (local_photos / f"{actual_sha}{ext}").write_bytes(raw_bytes)
                fm = framing_metrics(rgb)
                row = row | {
                    "dhash": dh,
                    "split": "TRAIN",
                    "width": rgb.width,
                    "height": rgb.height,
                    "format": decode_meta.format,
                    "framing_metrics": fm,
                }
                known_shas.add(actual_sha)
                known_dhashes.append(dh_int)
                additions.append(row)
        ledger.append(row | {
            "admission": "ADMITTED_DEVELOPMENT_TRAIN" if reason is None else "EXCLUDED",
            "reason": reason or "VERIFIED_RIGHTS_LABELS_VISUAL_AND_ISOLATION",
        })

    # 1. Volos (10.5281/zenodo.18323649, CC BY 4.0) — audit all 149 files, admit 17 pure healthy
    volos_audit = json.loads((PREP / "volos-audit.json").read_bytes())
    for rec in sorted(volos_audit, key=lambda x: x["stem"]):
        stem = rec["stem"]
        lbl = rec["labels"]
        is_volos_site = (rec["width"], rec["height"]) == (3060, 4080)
        row = {
            "image_id": f"{VOLOS}:{rec['name']}",
            "sha256": rec["sha256"],
            "source": VOLOS,
            "source_path": rec["name"],
            "source_label": json.dumps(lbl, sort_keys=True),
            "stratum_code": TECHNICAL_CLASSES[2],
            "license": "CC-BY-4.0",
            "attribution": "Emmanouil Savvakis, Dimitrios Kapetas, Eleftheria Maria Pechlivani (CERTH / University of Thessaly / UPCT)",
            "url": "https://zenodo.org/records/18323649",
            "split_group": "VOLOS:10.5281/zenodo.18323649:HEALTHY",
            "group_basis": "CONSERVATIVE_SINGLE_SITE_CAMPAIGN_NO_EXIF_PLANT_ID",
            "site_inferred": "Volos_Greece" if is_volos_site else "La_Palma_Spain",
        }
        if not is_volos_site:
            try_admit(row, None, ".png", "LA_PALMA_ABIOTIC_STRESS_EXCLUDED")
        elif stem not in VOLOS_PURE_HEALTHY_STEMS:
            why = "VOLOS_UNKNOWN_AND_OVERSIZE_15MIB" if stem == "IMG_015" else "VOLOS_MIXED_CHLOROSIS_LABEL"
            try_admit(row, None, ".png", why)
        else:
            raw = (PREP / "volos-healthy-imgs" / f"{stem}.png").read_bytes()
            try_admit(row, raw, ".png", None)

    # 2. Fetched Wikimedia Commons + iNaturalist CC-BY healthy + iNaturalist CC-BY-NC early blight
    fetched = json.loads((PREP / "fetched-candidates.json").read_bytes())
    for rec in fetched:
        if "sha256" not in rec:
            try_admit(rec, None, ".jpg", f"DOWNLOAD_FAILED:{rec.get('error', 'unknown')}")
            continue
        raw = (PREP / "photos" / f"{rec['sha256']}.jpg").read_bytes()
        img_id = rec["image_id"]
        if rec["source"] == "commons:Healthy_Potato_Plants":
            try_admit(rec, None, ".jpg", "VISUAL_REVIEW_NON_POTATO_OR_UNCLEAR_FOLIAGE")
        elif rec["source"] == INAT_EARLY:
            if img_id in INAT_EARLY_ADMIT_IDS:
                row = rec | {
                    "group_basis": "INAT_OBSERVER_DATE_BLOCK",
                    "scope_note": "ACADEMIC_NON_COMMERCIAL_DEVELOPMENT_ONLY",
                }
                try_admit(row, raw, ".jpg", None)
            else:
                try_admit(rec, None, ".jpg", "VISUAL_REVIEW_LANDSCAPE_DEAD_HAULM_OR_AMBIGUOUS")
        elif rec["source"] == INAT_HEALTHY:
            if img_id in INAT_HEALTHY_ADMIT_IDS:
                row = rec | {"group_basis": "INAT_OBSERVER_DATE_BLOCK"}
                try_admit(row, raw, ".jpg", None)
            else:
                try_admit(rec, None, ".jpg", "VISUAL_REVIEW_FLOWER_TUBER_STRESSED_OR_UNCLEAR")

    # 3. Tanzania earlyblt.zip (10.5281/zenodo.8286529, CC BY 4.0) — 72 visually reviewed new-day photos
    tz_picked = json.loads((AUDIT / "tz-earlyblt-review-list.json").read_bytes())
    with zipfile.ZipFile(PREP / "earlyblt.zip") as zf:
        for idx, rec in enumerate(tz_picked):
            raw = zf.read(rec["member"])
            im = Image.open(io.BytesIO(raw))
            gps = parse_gps(im.getexif().get_ifd(0x8825))
            matches = {c["group"] for c in tz_capture if c["day"] == rec["day"] or near(gps, c["geo"])}
            if idx in TZ_VISUAL_DUP_INDICES:
                group = next(iter(matches), f"TZ-EARLY-DAY:{rec['day'].replace(':', '-')}")
                row = tz_template | {
                    "image_id": f"{TZ}:{rec['member']}",
                    "sha256": rec["sha256"],
                    "source_path": rec["member"],
                    "split_group": group,
                    "capture_date": rec["day"],
                }
                try_admit(row, None, ".jpg", "VISUAL_NEAR_DUPLICATE_SAME_LEAF")
                continue
            if matches & val_groups or len(matches) > 1:
                raise ValueError(f"Unexpected VAL overlap or multi-block bridge for {rec['member']}")
            group = next(iter(matches), f"TZ-EARLY-DAY:{rec['day'].replace(':', '-')}")
            basis = "EXIF_DAY_OR_1KM_MATCH_TO_EXISTING_TRAIN_BLOCK" if matches else "EXIF_CAPTURE_DAY_NEW_BLOCK"
            row = tz_template | {
                "image_id": f"{TZ}:{rec['member']}",
                "sha256": rec["sha256"],
                "source_path": rec["member"],
                "split_group": group,
                "capture_date": rec["day"],
                "group_basis": basis,
            }
            try_admit(row, raw, ".jpg", None)

    return additions, ledger


def summarize_framing(rows: list, local_photos: Path) -> dict:
    by_cls = defaultdict(list)
    for r in rows:
        if isinstance(r.get("framing_metrics"), dict):
            fm = r["framing_metrics"]
        else:
            p = resolve_photo(r, local_photos)
            rgb = ImageOps.exif_transpose(Image.open(p)).convert("RGB")
            fm = framing_metrics(rgb)
        by_cls[r["stratum_code"]].append(fm)
    summary = {}
    for cls, items in sorted(by_cls.items()):
        n = len(items)
        gs = sorted(x["green_frac"] for x in items)
        bgs = sorted(x["border_green"] for x in items)
        summary[cls] = {
            "photos": n,
            "green_median": gs[n // 2],
            "border_green_p25": bgs[n // 4],
            "border_green_median": bgs[n // 2],
            "border_green_p75": bgs[3 * n // 4],
            "complex_bg_lt_035": sum(1 for x in items if x["border_green"] < 0.35),
            "mid_bg_035_065": sum(1 for x in items if 0.35 <= x["border_green"] < 0.65),
            "closeup_ge_065": sum(1 for x in items if x["border_green"] >= 0.65),
        }
    return summary


def run():
    if DEST.exists():
        raise FileExistsError(f"Output directory already exists: {DEST}")
    folds = assemble()
    challenge = read(CHALLENGE)
    DEST.mkdir(mode=0o700)
    local_photos = DEST / "photos"
    local_photos.mkdir(mode=0o700)

    additions, ledger = build_additions(folds, challenge, local_photos)
    write(DEST / "admission.json", ledger)
    folds["TRAIN"] = folds["TRAIN"] + additions
    verify_folds([*folds.values(), challenge])

    for split, rows in folds.items():
        write(DEST / f"{split}.json", rows)

    framing = {
        "TRAIN_run07": summarize_framing(folds["TRAIN"], local_photos),
        "VAL_DEC": summarize_framing(folds["VAL_DEC"], local_photos),
        "Field84": summarize_framing(challenge, local_photos),
    }
    write(DEST / "framing-summary.json", framing)

    checkpoint = ROOT / "base/mobilenet_v3_small-047dcff4.pth"
    if digest(checkpoint) != INITIAL_WEIGHTS:
        raise ValueError("Unexpected initial ImageNet checkpoint SHA-256")

    write(DEST / "plan.json", {
        "initial_sha256": INITIAL_WEIGHTS,
        "seed": SEED,
        "epochs": 6,
        "recipe": ASPECT_FIT,
        "folds": {s: digest(DEST / f"{s}.json") for s in folds},
        "field84": digest(ROOT / CHALLENGE),
        "reference_run05_results_sha256": digest(ROOT / "run-05-heldout/results.json"),
        "epoch_selection": "same val_rank as run-05; temperature by VAL_CAL",
        "policy_selection": (
            "VAL_DEC only, 0.25..0.95 step 0.05; <=5pp recall loss per disease vs run-05 proportional 0.45 "
            "(54/80, 56/76); minimize balanced healthy/other false acceptance; ties by worst recall, coverage, lower threshold"
        ),
        "sampler": "80/class/source-block-balanced, horizontal flips in TRAIN only",
        "g2_credit": False,
        "production_authorized": False,
    })

    print("Admitted to run-07 TRAIN:", Counter((r["stratum_code"], r["source"]) for r in additions), flush=True)
    print("Total run-07 TRAIN:", len(folds["TRAIN"]), Counter(r["stratum_code"] for r in folds["TRAIN"]), flush=True)

    initial = torch.load(checkpoint, map_location="cpu", weights_only=True)
    parts = {}
    for split, rows in folds.items():
        values = []
        for row in rows:
            p = resolve_photo(row, local_photos)
            values.append(field_tensor(p.read_bytes(), "TRAIN" if split == "TRAIN" else "VAL", ASPECT_FIT))
        parts[split] = (
            rows,
            torch.stack(values),
            torch.tensor([TECHNICAL_CLASSES.index(r["stratum_code"]) for r in rows]),
        )
        del values

    best, state, history, logits = fit_candidate("base", parts, initial, 6, paired=True)
    del parts

    weights = DEST / "aspect.safetensors"
    save_file(state, str(weights))
    model = build_pretrained_model(initial, seed=SEED)
    model.load_state_dict(state)
    for name, rows, pred in [
        ("val", folds["VAL_DEC"], logits["VAL_DEC"]),
        ("field84", challenge, score(model, tensors(challenge, "VAL", ASPECT_FIT))),
    ]:
        write_prediction_receipt(DEST / f"{name}.json", rows, pred, best["temperature"], best["threshold"])

    write(DEST / "results.json", {
        "selected": best,
        "epochs": history,
        "weights_sha256": digest(weights),
        "production_authorized": False,
    })
    print("run-07 finished. Selected epoch:", best.get("epoch"), "temp:", best["temperature"],
          "thr:", best["threshold"], "VAL_DEC macro_f1:", round(best["macro_f1"], 4), flush=True)


if __name__ == "__main__":
    torch.set_num_threads(4)
    torch.use_deterministic_algorithms(True)
    run()
