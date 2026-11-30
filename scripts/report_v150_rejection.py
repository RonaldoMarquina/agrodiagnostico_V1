"""Replay saved development decisions and select a constrained operating threshold on DEC."""
from collections import Counter, defaultdict
import csv
from hashlib import sha256
import json
from pathlib import Path

ROOT = Path('.local/ml-v1.5.0-experiment')
EARLY, LATE, HEALTHY, OTHER = CLASSES = ('POTATO_EARLY_BLIGHT','POTATO_LATE_BLIGHT','POTATO_HEALTHY','OTHER_CROP')
OUTPUTS = (EARLY, LATE, 'REJECT_CLASS_ARGMAX', 'BELOW_THRESHOLD')
OLD = ROOT/'run-05-heldout'
NEW = ROOT/'run-06'


def read(path):
    return json.loads(path.read_bytes())


def replay(pred, threshold):
    if pred['argmax'] in (HEALTHY, OTHER):
        return OUTPUTS[2]
    if pred['argmax'] not in (EARLY, LATE) or not 0 <= pred['confidence'] <= 1:
        raise ValueError('Invalid saved prediction')
    return pred['argmax'] if pred['confidence'] >= threshold else OUTPUTS[3]


def matrix(preds, threshold):
    counts = {k: Counter() for k in CLASSES}
    for pred in preds:
        counts[pred['truth']][replay(pred, threshold)] += 1
    return counts


def metrics(counts):
    totals = {k:sum(v.values()) for k,v in counts.items()}
    accepted = {k:counts[k][EARLY]+counts[k][LATE] for k in CLASSES}
    correct = sum(counts[k][k] for k in (EARLY,LATE))
    covered = accepted[EARLY]+accepted[LATE]
    recalls = [counts[k][k]/totals[k] for k in (EARLY,LATE)]
    f1 = [2*counts[k][k]/(totals[k]+sum(r[k] for r in counts.values())) for k in (EARLY,LATE)]
    return dict(recall=recalls, f1_macro=sum(f1)/2, coverage=[covered,totals[EARLY]+totals[LATE]],
                selective_errors=[covered-correct,covered], all_errors=[sum(accepted.values())-correct,sum(accepted.values())],
                false_healthy=accepted[HEALTHY], false_other=accepted[OTHER], abstentions=sum(totals.values())-sum(accepted.values()),
                balanced_false=(accepted[HEALTHY]/totals[HEALTHY]+accepted[OTHER]/totals[OTHER])/2,
                matrix={k:[row[out] for out in OUTPUTS] for k,row in counts.items()})


def choose(curve, reference):
    eligible = [(t,m) for t,m in curve if all(a >= b-0.05-1e-12 for a,b in zip(m['recall'],reference))]
    if eligible:
        return min(eligible, key=lambda x:(x[1]['balanced_false'], -min(x[1]['recall']), -x[1]['coverage'][0], x[0]))[0]
    return None


def run():
    receipts = {'05-direct':(OLD,'DIRECT_RESIZE_224-'), '05-aspect':(OLD,'ASPECT_FIT_224_NEUTRAL_PAD-'),
                '06-aspect':(NEW,'')}
    manifest = {'val':read(OLD/'VAL_DEC.json'), 'field84':read(ROOT/'field-val-comparison/frozen-val/VAL.json')}
    reference = [55/80,56/76]
    evidence, by_source = {}, []
    for arm,(directory,prefix) in receipts.items():
        panels = {p:read(directory/(prefix+p+'.json')) for p in manifest}
        for p,data in panels.items():
            expected = [(r['sha256'],r['stratum_code'],r['split_group']) for r in manifest[p]]
            if [(r['sha256'],r['truth'],r['split_group']) for r in data['predictions']] != expected:
                raise ValueError('Receipt and validation fold differ')
            for pred in data['predictions']:
                if replay(pred,data['threshold']) != (pred['abstention_cause'] or pred['visible']):
                    raise ValueError('Stored decision cannot be reproduced')
        val = panels['val']
        curve = [(i/20, metrics(matrix(val['predictions'],i/20))) for i in range(5,20)]
        selected = choose(curve,reference)
        arm_data = {'selected_threshold':selected, 'curve_val':curve, 'results':{},
                    'receipt_sha256':{p:sha256((directory/(prefix+p+'.json')).read_bytes()).hexdigest() for p in panels}}
        policies = [('original',val['threshold'])]
        if selected is not None:
            policies.append(('constrained',selected))
        for policy,t in policies:
            result = {}
            for panel,receipt in panels.items():
                pred = receipt['predictions']
                result[panel] = metrics(matrix(pred,t))
                groups = defaultdict(list)
                for row,decision in zip(manifest[panel],pred):
                    groups[(row['source'],decision['truth'])].append(decision)
                for (source,truth),items in sorted(groups.items()):
                    row = matrix(items,t)[truth]
                    by_source.append([arm,policy,t,panel,source,truth,len(items),len({i['split_group'] for i in items}),
                                      *[row[k] for k in OUTPUTS]])
            arm_data['results'][policy] = result
        evidence[arm] = arm_data
    (NEW/'policy-comparison.json').write_text(json.dumps(evidence,indent=2)+'\n')
    with Path('docs/evidence/INCREMENTO-4-V1.5.0-RUN06-POR-FUENTE.csv').open('w',newline='') as f:
        writer = csv.writer(f,lineterminator='\n')
        writer.writerow(['modelo','politica','umbral','panel','fuente','etiqueta','fotos','bloques','publica_temprano',
                         'publica_tardio','abstencion_clase_rechazo','abstencion_confianza'])
        writer.writerows(by_source)


if __name__ == '__main__':
    run()
