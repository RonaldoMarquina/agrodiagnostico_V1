"""Reproduce run-06 from the private data inventory and immutable run-05 folds."""
from collections import Counter
from itertools import combinations
from math import asin, cos, isfinite, radians, sin, sqrt

import torch
from safetensors.torch import save_file

from compare_v150_heldout_field import assemble, tensors
from audit_v150_cajamarca_errors import ROOT, read, write, photo, digest
from evaluate_v150_cajamarca import dhash
from run_v150_field_experiment import (
    ASPECT_FIT, INITIAL_WEIGHTS, SEED, SPEC, TECHNICAL_CLASSES, decode_image_to_rgb,
    field_tensor, fit_candidate, score, write_prediction_receipt,
)
from agro_ml.v142_transfer import build_pretrained_model

DEST = ROOT / "run-06"
PREP = ROOT / "run-06-prep"
TZ = "10.5281/zenodo.8286529"
INAT = "iNaturalist:2026-11-28:field-foliage"
CHALLENGE = "field-val-comparison/frozen-val/VAL.json"


def near(a, b):
    if not a or not b or not all(map(isfinite, [*a, *b])):
        return False
    x, y = map(radians, a)
    u, v = map(radians, b)
    hav = sin((x-u)/2)**2 + cos(x)*cos(u)*sin((y-v)/2)**2
    return 12742 * asin(sqrt(hav)) <= 1


def related(a, b):
    return (bool(a['day']) and a['day'] == b['day']) or near(a.get('geo'), b.get('geo'))


def build_additions(folds, challenge):
    controls = [row for rows in folds.values() for row in rows] + challenge
    known = {r['sha256'] for r in controls}
    visuals = [int(r['dhash'], 16) for r in controls]
    val_groups = {r['split_group'] for r in folds['VAL_CAL'] + folds['VAL_DEC'] + challenge}
    by_sha = {r['sha256']: r for r in controls if r['source'] == TZ}
    capture = []
    for label in TECHNICAL_CLASSES[:3]:
        for meta in read('development-v1/tz-'+label+'.json')['rows']:
            if meta['sha256'] in by_sha:
                capture.append(dict(day=meta['capture_date'], geo=meta['geo'],
                                    group=by_sha[meta['sha256']]['split_group']))
    template = next(r for r in folds['TRAIN'] if r['source'] == TZ and r['stratum_code'] == TECHNICAL_CLASSES[2])
    candidates = []
    if digest(PREP/'tz-metadata.json') != '399c3238df3862695a6b8b36ad308c73518fd1f53f22d18f4ce9d518384d8ef8':
        raise ValueError('Tanzania inventory differs from the visual review')
    metas = read('run-06-prep/tz-metadata.json')
    for meta in metas:
        groups = {c['group'] for c in capture if related(meta, c)}
        reason = None
        if not ('2022:11:22' <= (meta['day'] or '') <= '2023:04:08'):
            reason = 'OUTSIDE_DOCUMENTED_CAMPAIGN'
        elif len(groups) != 1 or groups & val_groups:
            reason = 'UNRESOLVED_OR_HELD_CAPTURE'
        if meta['sha256'] == 'e7c4f7bd11858fc6c409be003b156506082bd97c4af2e20e750a94d281774f17':
            reason = 'AMBIGUOUS_DARK_LEAF_SURFACE'
        row = template | dict(image_id=TZ+':'+meta['source_path'], sha256=meta['sha256'],
                              source_path=meta['source_path'], split_group=next(iter(groups), ''),
                              group_basis='EXIF_DAY_OR_1KM_MATCH_TO_EXISTING_TRAIN_BLOCK')
        candidates.append((row, reason))
    # A new capture must not bridge two historical blocks, including via another new capture.
    for i, (row, reason) in enumerate(candidates):
        if any(related(metas[i], m) and row['split_group'] != candidates[j][0]['split_group']
               for j, m in enumerate(metas)):
            candidates[i] = (row, reason or 'AMBIGUOUS_NEW_CAPTURE_LINK')
    for row in read('run-04-external/manifest.json'):
        if row['source'] == INAT:
            if row['license'] != 'CC-BY' or not all(row[k] for k in ('attribution','url','license_evidence_url','source_label')):
                raise ValueError('Incomplete photo rights')
            candidates.append((row | dict(split='TRAIN'), None))
    additions, ledger = [], []
    for row, reason in candidates:
        p = PREP/'photos'/(row['sha256']+'.jpg') if row['source']==TZ else photo(row)
        if digest(p) != row['sha256']:
            raise ValueError('Photo digest mismatch')
        rgb, _ = decode_image_to_rgb(p.read_bytes(), SPEC)
        h = dhash(rgb)
        if row['source'] == INAT and h != row['dhash']:
            raise ValueError('Unexpected perceptual hash')
        visual = int(h, 16)
        if row['sha256'] in known or any((v ^ visual).bit_count() <= 6 for v in visuals):
            reason = reason or 'DUPLICATE_OR_VISUALLY_SIMILAR'
        if row['split_group'] in val_groups:
            reason = reason or 'HELD_GROUP'
        row = row | dict(dhash=h, admission='EXCLUDED' if reason else 'ADMITTED_DEVELOPMENT_TRAIN',
                         reason=reason or 'RIGHTS_LABEL_CAPTURE_AND_OVERLAP_SCREEN')
        ledger.append(row)
        if not reason:
            additions.append(row)
            known.add(row['sha256'])
            visuals.append(visual)
    return additions, ledger


def verify_folds(partitions):
    for left, right in combinations(partitions, 2):
        for key in ('split_group', 'sha256'):
            if {r[key] for r in left} & {r[key] for r in right}:
                raise ValueError('Shared validation group or hash')
        hashes = [int(r['dhash'],16) for r in right]
        if any((int(r['dhash'],16) ^ h).bit_count() <= 6 for r in left for h in hashes):
            raise ValueError('Possible visual duplication across partitions')


def run():
    folds = assemble()
    challenge = read(CHALLENGE)
    additions, ledger = build_additions(folds, challenge)
    DEST.mkdir(mode=0o700)
    write(DEST/'admission.json', ledger)
    folds['TRAIN'] = folds['TRAIN'] + additions
    verify_folds([*folds.values(), challenge])
    for fold, rows in folds.items():
        write(DEST/(fold+'.json'), rows)
    checkpoint = ROOT/'base/mobilenet_v3_small-047dcff4.pth'
    if digest(checkpoint) != INITIAL_WEIGHTS:
        raise ValueError('Unexpected initial weights')
    write(DEST/'plan.json', dict(initial_sha256=INITIAL_WEIGHTS, seed=SEED, epochs=6,
          folds={s:digest(DEST/(s+'.json')) for s in folds}, field84=digest(ROOT/CHALLENGE),
          recipe=ASPECT_FIT, epoch_selection='same val_rank as run-05; temperature by VAL_CAL',
          policy_selection='VAL_DEC only, 0.25..0.95 step 0.05; <=5pp recall loss per disease vs run05 aspect; minimize mean healthy/other false acceptance; ties by worst recall then coverage then lower threshold',
          sampler='80/class/source-block-balanced, flips as run-05', authorized=False))
    print('Admitted', Counter(r['source'] for r in additions), flush=True)
    initial = torch.load(checkpoint, map_location='cpu', weights_only=True)
    parts = {}
    for split, rows in folds.items():
        values = []
        for row in rows:
            local = PREP/'photos'/(row['sha256']+'.jpg')
            path = local if local.is_file() else photo(row)
            values.append(field_tensor(path.read_bytes(), 'TRAIN' if split=='TRAIN' else 'VAL', ASPECT_FIT))
        parts[split] = rows, torch.stack(values), torch.tensor([TECHNICAL_CLASSES.index(r['stratum_code']) for r in rows])
        del values
    best, state, history, logits = fit_candidate('base', parts, initial, 6, paired=True)
    del parts
    weights = DEST/'aspect.safetensors'
    save_file(state, str(weights))
    model = build_pretrained_model(initial, seed=SEED)
    model.load_state_dict(state)
    for name,rows,pred in [('val',folds['VAL_DEC'],logits['VAL_DEC']),
                           ('field84',challenge,score(model,tensors(challenge,'VAL',ASPECT_FIT)))]:
        write_prediction_receipt(DEST/(name+'.json'),rows,pred,best['temperature'],best['threshold'])
    write(DEST/'results.json', dict(selected=best, epochs=history, weights_sha256=digest(weights)))


if __name__ == '__main__':
    torch.set_num_threads(4)
    torch.use_deterministic_algorithms(True)
    run()
