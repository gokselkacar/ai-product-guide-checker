"""Independent audit of the headline figures. Uses only the Python standard library."""
import argparse
import csv
import json
from collections import Counter
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("batch", type=Path, help="Folder containing trials.jsonl and results.json")
parser.add_argument("--answers", type=Path, default=Path("evaluation/answers.csv"))
args = parser.parse_args()
with args.answers.open() as handle:
    answers = {row["id"]: row for row in csv.DictReader(handle)}
with (args.batch / "trials.jsonl").open() as handle:
    trials = [json.loads(line) for line in handle if line.strip()]
results = json.loads((args.batch / "results.json").read_text())
counts = Counter((r["id"], r["method"], r["round"]) for r in trials)
expected = {(case, method, n) for case in answers
            for method in ("pictures","controls","replay","rules")
            for n in range(1, 2 if method == "rules" else 4)}
if len(answers) != 32 or len(trials) != 320 or set(counts) != expected:
    raise SystemExit("Missing or duplicated trials")
for method in ["pictures","controls","replay","rules"]:
    subtotal = Counter()
    missing = {"wrong": "defect", "missing": "blocked"}
    for r in trials:
        if r["method"] != method:
            continue
        key = answers[r["id"]]
        route = r["notice"]["action"]
        target = key["route"]
        assigned = route == target and (route != "uncertain" or r["stale"] is True)
        draft = bool(r["notice"].get("proposal"))
        if draft != r["verification"]["attempted"]:
            raise SystemExit("Missing verifier result for " + r["id"])
        if key["family"] == "misfile" and r["pixels"]:
            raise SystemExit("Hidden change was visible")
        valid = draft and r["verification"]["ok"]
        if valid and r["verification"]["file"]["status"] != "passed":
            raise SystemExit("Inconsistent verification")
        subtotal["cases"] += 1
        subtotal["correct"] += assigned
        subtotal["firstPass"] += assigned and r["round"] == 1
        subtotal["errors"] += bool(r.get("inference", {}).get("error"))
        if key["product"] in missing:
            subtotal["failures"] += 1
            subtotal["misses"] += route != missing[key["product"]]
        if key["article"] == "stale":
            subtotal["guideProblems"] += 1
            subtotal["guideMiss"] += r["stale"] is not True
        if target == "keep":
            subtotal["clean"] += 1
            subtotal["falseAlerts"] += route != "keep"
        else:
            subtotal["unsafe"] += route == "keep"
            cue = r.get("cue")
            hit = bool(cue) and str(cue["step"]) == key["step"] and (route != "uncertain" or assigned)
            subtotal["timeHits"] += hit and int(key["start"]) <= cue["pts"] < int(key["end"])
        subtotal["edits"] += draft
        subtotal["fixable"] += target == "revise"
        subtotal["fixed"] += valid and target == "revise"
        subtotal["unsafeApproval"] += valid and target != "revise"
    for metric in ("cases","correct","firstPass","errors","failures","misses","clean",
                   "guideProblems","guideMiss","falseAlerts","unsafe","edits","fixed",
                   "fixable","unsafeApproval","timeHits"):
        if subtotal[metric] != results["methods"][method][metric]:
            raise SystemExit(f"Disagreement for {method}, {metric}")
    print(f"{method:10}  decisions {subtotal['correct']:2}/{subtotal['cases']}  "
          f"missed {subtotal['misses']:2}/{subtotal['failures']}  "
          f"fixed {subtotal['fixed']:2}/{subtotal['fixable']}  "
          f"false alerts {subtotal['falseAlerts']:2}/{subtotal['clean']}")
print("64 headline counts match the grader.")
