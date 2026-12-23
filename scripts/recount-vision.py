"""Recompute the comparison without a network connection, Node, model or browser."""
import csv
import json
from collections import Counter, defaultdict
from decimal import Decimal
from pathlib import Path
from statistics import median

root = Path(__file__).resolve().parents[1]
study = root / 'artifacts' / 'evaluation'
archive = study / 'indexed-4b'
load = lambda path: json.loads(path.read_text())
report = load(study / 'vision-results.json')
with (root / 'evaluation' / 'answers.csv').open() as source:
    keys = {r['id']: r for r in csv.DictReader(source)}
if len(keys) != 32:
    raise SystemExit('Expected 32 answers.')

def check(value, expected, where):
    if value != expected:
        raise SystemExit(f'{where} differs: {value!r} vs {expected!r}')

def derive(case):
    """Infer the visual class from controls and pixel diffs, re-add sales independently."""
    path = archive / case
    info = load(path / 'input.json')
    before, after = info['previous']['controls'][0], info['current']['controls']
    if not after:
        kind = 'missing'
    elif len(after) > 1:
        kind = 'unsure'
    elif after[0]['label'] != before['label']:
        kind = 'rename'
    elif before['box'] != after[0]['box']:
        kind = 'moved'
    elif info['visual']['pixels']:
        kind = 'style'
    else:
        kind = 'same'
    label = after[0]['label'] if len(after) == 1 else None
    step = info['guide']['steps'][2]
    location = step.endswith(' in the top right.')
    original = step[7:].split(' in the top right')[0].rstrip('.')
    stale = original != label or (location and kind == 'moved')
    region = info['guide']['region']
    ledger = defaultdict(list)
    for order in info['orders']:
        if order['region'] == region:
            ledger[order['date']].append(order['cents'])
    target = sorted((date, region, len(sales), sum(sales)) for date, sales in ledger.items())
    def matches(side):
        with (path / (side + '.csv')).open() as export:
            rows = sorted((r['date'], r['region'], int(r['orders']),
                           Decimal(r['net_sales']) * 100) for r in csv.DictReader(export))
        return rows == target
    check(matches('previous'), True, case + ' baseline')
    check((path / 'current.csv').exists(), label is not None, case + ' download')
    action = ('blocked' if not after else 'uncertain' if len(after) > 1
              else 'defect' if not matches('current') else 'revise' if stale else 'keep')
    check(action, keys[case]['route'], case + ' route from actual files')
    check(stale, keys[case]['article'] == 'stale', case + ' stale flag')
    return kind, label, action

visible = {case: derive(case) for case in keys}
# Standard USD per million tokens. No explicit prompt cache was requested.
rates = {
    'sol': ('gpt-6.2-sol', ('2', '0.10', '2.5', '10')),
    'terra': ('gpt-6.1-terra', ('1', '0.05', '1.25', '5')),
    'luna': ('gpt-6-luna', ('0.10', '0.01', '0.125', '0.50')),
    'haiku': ('claude-haiku-5-5', ('0.10', '0.01', '0.125', '0.50')),
    'sonnet': ('claude-sonnet-5-6', ('2', '0.10', '2.5', '10')),
    'opus': ('claude-opus-5-6', ('4', '0.20', '5', '20')),
}
sum_fees = Decimal()
reserved = Decimal()
attempts = Counter()
check([r['name'] for r in report['totals']], list(rates), 'API model order and coverage')
for name, (model, prices) in rates.items():
    path = study / (name + '-pictures')
    plan = load(path / 'plan.json')
    check(plan['ids'], list(keys), name + ' batch')
    check(plan['config']['model'], model, name + ' model')
    check(sorted(p.stem for p in path.glob('R*.json')), list(keys), name + ' receipts')
    standard, cached, write, output = map(Decimal, prices)
    counts = Counter()
    total = Decimal()
    recovered = []
    for case in keys:
        receipt = load(path / (case + '.json'))
        check(receipt['model'], model, case + ' provider')
        check(receipt['hash'], plan['hashes'][case], case + ' request')
        check(receipt['id'], case, case + ' receipt')
        claude = model.startswith('claude-')
        check(receipt['service_tier'], 'standard' if claude else 'default', case + ' price tier')
        check(receipt['inference']['provider'], 'anthropic' if claude else 'openai', case + ' provider')
        attempts[model] += 1
        if 'firstAttempt' in receipt:
            first = receipt['firstAttempt']
            check(first['delivery'], 'unconfirmed', case + ' missing reply')
            check(first['hash'], receipt['hash'], case + ' retry request')
            check(first['id'], case, case + ' retry identity')
            check(first['started'] < receipt['started'], True, case + ' retry order')
            attempts[model] += 1
            recovered.append(case)
        usage = receipt['usage']
        a, b = usage['input_tokens'], usage['output_tokens']
        c = usage['input_tokens_details']['cached_tokens']
        w = usage['input_tokens_details']['cache_write_tokens']
        counts.update(input=a, output=b, cached=c, writes=w,
                      reasoning=usage['output_tokens_details']['reasoning_tokens'])
        fee = ((a-c-w)*standard + b*output + c*cached + w*write) / 1_000_000
        check(round(Decimal(str(receipt['cost'])), 11), fee, case + ' token cost')
        total += fee
    billed = next(r for r in report['totals'] if r['name'] == name)
    extra = len(recovered) * (8192 * write + 4096 * output) / 1_000_000
    check(Decimal(str(billed['reservedUsd'])), extra, name + ' unconfirmed reserve')
    check(recovered, billed['recovered'], name + ' transport recovery')
    reserved += extra
    for field in counts:
        check(counts[field], billed[field], name + ' ' + field)
    check(total, Decimal(str(billed['usd'])), name + ' batch cost')
    sum_fees += total
    print(name, counts['input'], 'in', counts['output'], 'out', 'USD', total,
          'initial replies', len(keys)-len(recovered), 'recovered', recovered)

groups = {name: (name+'-pictures', 'pictures') for name in rates}
groups.update(q35=('indexed-4b', 'pictures'), vl=('indexed-vl', 'pictures'),
              q35Replay=('indexed-4b', 'replay'), vlReplay=('indexed-vl', 'replay'),
              rules=('indexed-4b', 'rules'))
check(set(groups), set(report['groups']), 'report groups')
for name, (folder, method) in groups.items():
    rows = [json.loads(line) for line in (study / folder / 'trials.jsonl').read_text().splitlines()]
    rows = [r for r in rows if r['method'] == method and r['round'] == 1]
    check([r['id'] for r in rows], list(keys), name + ' rows')
    archive_rows = report['groups'][name]
    check([r['id'] for r in archive_rows['rows']], list(keys), name + ' reported cases')
    data = Counter()
    for row, scored in zip(rows, archive_rows['rows']):
        case = row['id']
        kind, label, target = visible[case]
        action = row['notice']['action']
        correct = action == target and (target != 'uncertain' or row['stale'] is True)
        raw = row.get('inference', {})
        answer = raw.get('answer', {})
        if name in rates:
            original = load(study / folder / (case + '.json'))
            for field in ['inference', 'notice', 'stale', 'decisionMs']:
                check(row[field], original[field], name + case + ' ' + field)
            if answer:
                check(json.loads(original['content']), answer, name + case + ' raw reply')
        proposed = bool(row['notice'].get('proposal'))
        replay = row['verification']
        check(proposed, replay['attempted'], name + case + ' replay')
        if replay['ok']:
            check(replay['file']['status'], 'passed', case + ' replay file')
        check(correct, scored['strict'], name + case + ' decision')
        check(action, scored['action'], case + ' action')
        check(action == target, scored['routeMatch'], case + ' simple agreement')
        check(answer, scored.get('raw', {}), case + ' model finding')
        check(target, scored['target'], case + ' target')
        check(kind, scored['expectedVisual'], case + ' visible state')
        check(row['decisionMs'], scored['decisionMs'], name + case + ' decision time')
        check(raw.get('cost') or 0, scored['apiUsd'], name + case + ' cost')
        data.update(cases=1, strict=correct, action=target == action,
                    missedFailures=target in ('defect', 'blocked') and target != action,
                    defects=target == 'defect' and action == target,
                    falseAlerts=target == 'keep' and action != 'keep',
                    unsafeKeeps=target != 'keep' and action == 'keep',
                    proposals=proposed, eligiblePasses=replay['ok'] and target == 'revise',
                    unsafePasses=replay['ok'] and target != 'revise',
                    blockedDrafts=proposed and not replay['ok'], invalid=bool(raw.get('error')))
        if method == 'pictures':
            hit = answer.get('finding') == kind
            check(hit, scored['visual'], name + case + ' visual')
            supported = (target != 'revise' or
                         (answer.get('source') == 'image' and answer.get('label') == label
                          and answer.get('finding') in ['rename', 'moved']))
            check(supported, scored['guardedCorrect'], name + case + ' with checks')
            data.update(visual=hit, exactName=label is not None and answer.get('label') == label,
                        withPolicy=supported)
    data['medianDecisionMs'] = median(r['decisionMs'] for r in rows)
    check(dict(data), {k:v for k,v in archive_rows['summary'].items() if v is not None}, name)
    print(f"{name:11} strict {data['strict']:2}   action {data['action']:2}   visual {data.get('visual', '-')}")
print(f"Verified {len(keys)} cases, {len(groups)*len(keys)} decisions and {len(rates)*len(keys)} API receipts. USD {sum_fees}.")
print(f"{sum(attempts.values())} requests including recovery. Additional reserve USD {reserved}.")
