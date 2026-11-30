"""Audit the saved run-03 decisions and produce private indexed review sheets."""
from collections import Counter, defaultdict
from hashlib import sha256
from itertools import groupby
import json
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw

ROOT = Path(".local/ml-v1.5.0-experiment")
DEST = ROOT / "campo-05-audit"
INRAE = "10.57745/D6DVD5/v4"
GHANA = "10.17632/bwh3zbpkpv.1"


def read(path):
    return json.loads((ROOT / path).read_bytes())


def write(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def photo(row):
    name = row["sha256"] + ".jpg"
    for folder in ("development-v2/photos", "development-v3/photos", "external-base-preflight/photos",
                   "run-04-external/photos", "field-val-comparison/frozen-val/photos"):
        path = ROOT / folder / name
        if path.is_file():
            if digest(path) != row["sha256"]:
                raise ValueError("Image hash mismatch")
            return path
    raise FileNotFoundError(name)


def sheet(rows, name):
    canvas = Image.new("RGB", (800, ((len(rows)+5)//6)*119), "white")
    draw = ImageDraw.Draw(canvas)
    for i, row in enumerate(rows):
        with Image.open(photo(row)) as img:
            image = ImageOps.exif_transpose(img).convert("RGB")
        image.thumbnail((130, 96))
        x, y = i % 6 * 133, i // 6 * 119
        canvas.paste(image, (x, y))
        draw.text((x, y+97), str(i+1)+" "+row["sha256"][:7], fill="black")
    canvas.save(DEST / (name+".jpg"))
    write(DEST / (name+".json"), rows)


def main():
    DEST.mkdir(mode=0o700, exist_ok=True)
    source = "run-04-external/"
    if digest(ROOT / source / "predictions.json") != "3bc52cafee1c9207b0d30b36dd26a0df0a201a10a056cccc43e01d7dadb43a67":
        raise ValueError("Historical predictions changed")
    rows = {r["sha256"]: r for r in read(source+"manifest.json")}
    train = read("development-v3/TRAIN.json")  # Actual TRAIN of the evaluated candidate
    scored = defaultdict(list)
    for pred in read(source+"predictions.json"):
        r = rows[pred["sha256"]]
        if r["source"] != "10.17632/kh8xjh2zyh.1":
            continue
        if r["stratum_code"] != pred["truth"] or r["image_id"] != pred["image_id"]:
            raise ValueError("Incorrect prediction join")
        key = (pred["truth"], pred["visible"])
        scored[key].append(r | {"prediction": pred})
    groups = [(("POTATO_HEALTHY","POTATO_LATE_BLIGHT"),35,"healthy-errors"),
              (("POTATO_LATE_BLIGHT","NO_CONCLUYENTE"),24,"late-rejected")]
    for key, n, name in groups:
        selected = sorted(scored[key], key=lambda r:r["sha256"])[:n]
        for row in selected:
            dist, closest = min(((int(t["dhash"],16)^int(row["dhash"],16)).bit_count(), t["sha256"]) for t in train)
            row.update(nearest_train_dhash_distance=dist, nearest_train_sha256=closest)
        sheet(selected, name)
        print(name, len(scored[key]), Counter(r['prediction']['abstention_cause'] for r in scored[key]),
              'distance', min(r['nearest_train_dhash_distance'] for r in selected),
              max(r['nearest_train_dhash_distance'] for r in selected))
    train4 = read("run-04/TRAIN.json")
    examples = []
    for _, entries in groupby(sorted(train4,key=lambda r:(r["source"],r["stratum_code"],r["sha256"])),
                              key=lambda r:(r["source"],r["stratum_code"])):
        examples.extend(list(entries)[:2])
    sheet(examples, "train-frames")


if __name__ == "__main__":
    main()
