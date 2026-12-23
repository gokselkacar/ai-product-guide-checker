# Recount and repeat the study

The five dashboard examples helped develop the checker. The scored release uses 32 different synthetic cases, with four cases in each of eight families. A separate 32-case pilot exposed a problem with evidence citations. The pilot is excluded from the final results.

## Verify the saved numbers

From the unzipped project root, use Python 3. This path needs neither a model nor a package installation.

```sh
python3 scripts/recount.py artifacts/evaluation/indexed-4b
python3 scripts/recount.py artifacts/evaluation/indexed-vl
python3 scripts/recount.py artifacts/evaluation/initial-4b --answers artifacts/evaluation/initial-4b/source/evaluation/answers.csv
```

Each call independently reads the expected answers and all 320 trial records. It checks the case, method and round combinations, detects missing verification, and compares 64 counts with the TypeScript grader. The archive includes the screenshots, inputs, downloaded files where available and captions for both final studies. It includes the five playable dashboard examples. Fresh evaluations also produce an original tutorial MP4 for each case. The project archive omits these repeated study videos.

To trace one answer by hand, look up R04 in [the answer table](../evaluation/answers.csv). In `artifacts/evaluation/indexed-4b/R04/`, compare `previous.csv` and `current.csv`. Re-add the orders for the first date in `input.json`. Then read the ten R04 entries in the parent `trials.jsonl`. Look at `inference.answer`, `notice` and `verification` in that order. The screenshots can be accurate while the exported amount is wrong.

## What each method receives

| Method | Evidence used for the initial decision | What can change the decision |
| --- | --- | --- |
| A | Four guide steps and two pre-click images | The model’s visual assessment |
| B | A plus visible labels, accessible names and button locations | Control matching and a supported model label |
| C | B plus click and download evidence when available | The validated file can veto an edit |
| D | The same browser and file checks, with no model | Original label or a fixed Download CSV and Export CSV dictionary |

The [eight-model comparison](vision.md) uses the same prompts, image processing and original first-round scoring rule. It adds a separate action-only score and a visible-change score. Method A cannot diagnose a bad file. An image-based “unsure” leaves the guide status unknown, so the original score withholds the point even when investigation is the right action.

Playwright captures a common pair per case. The full experiment has access to the underlying file, but A and B do not receive the outcome for their initial decisions. The model sees 654 × 368 images. The pixel comparison uses the 1308 × 736 originals and a pixelmatch threshold of 0.1. The driver checks the original release first. A broken baseline stops collection.

The label table lives outside the checker. The run fingerprint includes its bytes so changes invalidate a batch. The grader reads the labels after collection. All methods record their decisions on a case before a fresh browser tests any draft. Each model method runs three times at temperature 0 with seed 7. The rules run once. Thus each checkpoint has 288 inferences and 32 rules-only trials. Repeated trials reuse inputs and are correlated.

## Measured outcomes on 22 December 2026

The two runs used an M4 Pro with 48 GiB, Node 22.24.0, Playwright 1.66.0, Chromium 160.0.8195.19 and Ollama 0.40.25. See each `freeze.json` for the exact prompt, model digest and input fingerprint.

| Method with Qwen3.5 4B | Correct on run 1 | Failure misses | False alerts | Verified fixes | Unsafe drafts passing replay | Median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 15/32 | 36/36 | 0/30 | 15/18 | 3 | 2.59 s |
| B | 24/32 | 24/36 | 0/30 | 18/18 | 0 | 2.57 s |
| C | 32/32 | 0/36 | 0/30 | 18/18 | 0 | 1.95 s |
| D | 30/32 | 0/12 | 0/10 | 4/6 | 0 | 0.49 s |

Only the first numeric column counts each case once. A missed product failure means a bad file or missing action was not identified. A false alert is any action other than keeping a working guide with a valid file. A verified fix requires an eligible edit and a passing reader. An unsafe pass is a draft that replay accepted on an ineligible case. The experiment never records human approval.

These are **system decisions**. In method C both checkpoints identified the appropriate action in 96/96 trials. Neither model’s own answer identified the file defect on any of the 24 relevant trials per checkpoint. The validator caught them. Qwen3.5 also had nine invalid answers, all on ambiguous cases where the control check required investigation anyway. An invalid answer remains visible even if the system decision is correct.

| Raw finding with method C | Qwen3.5 4B | Qwen3-VL 4B Instruct |
| --- | ---: | ---: |
| Correctly described a move | 10/12 | 0/12 |
| Correctly described a colour change | 6/12 | 0/12 |
| Recognised a missing button | 12/12 | 9/12 |
| Invalid replies | 9/96 | 3/96 |
| Median check time | 1.95 s | 1.77 s |

Qwen3.5 is the default because the evidence review benefits from better visual descriptions. Qwen3-VL Instruct was faster on this machine and had fewer invalid answers. The two models matched on first-run action counts in all methods. Their errors differed. With screenshots alone, Qwen3-VL generated 18 false alerts in 30 clean trials and 12 unsafe passes. Qwen3.5 generated zero and three respectively. Neither model was fine-tuned for this project.

The six fixable cases include two moves with explicit placement instructions. The model helped on R02 and R17, where the simple dictionary did not recognise “Save CSV file” and “Get sales data”. A larger dictionary could narrow that advantage.

## Repeat with new runs

With both local checkpoints installed and the private model service running, choose fresh batch names. Finished folders are preserved.

```sh
pnpm evaluate repeat-35
GUIDE_LOCAL_MODEL=qwen3-vl:4b-instruct pnpm evaluate repeat-vl
pnpm exec tsx scripts/check-pair.ts repeat-35 repeat-vl
python3 scripts/recount.py artifacts/evaluation/repeat-35
python3 scripts/recount.py artifacts/evaluation/repeat-vl
```

The grader runs automatically. `pnpm grade repeat-35` rescores a complete, matching batch and updates the dashboard. For an interrupted batch use the same model, versions and name with `--resume`. An edited checker, fixture, answer key or scoring file requires a fresh batch. Comparing a new prompt on these same cases is a regression check. Reserve unseen cases for another independent estimate.

The two saved batches share fingerprint `925cc4e48c8b5badf7c7dc1c909ccc03bed0492b0d715480ccc61105c318085b`. Their guides, orders, captured controls, file results and indexed cues matched. Thirty pairs matched pixel for pixel. R02 differed by one pixel, R26 by four. The paired audit used the same saved image bytes for both checkpoints on those two cases. All 12 additional decisions and proposals agreed with the originals. The check saves `artifacts/evaluation/comparison-check.json` separately from scored trials.

## Failure analysis and limits

The pilot rejected 93 of 96 image-only answers. Ninety cited evidence they had not received. The response schema now offers only source names present in the input packet. The application still validates the returned source and label. This is a constrained decoding change. No model weights changed.

Method C matched the declared cue window in 66/66 affected trials on each model. The recordings use browser captures paced to a script with indexed captions. The checker reads decoded frame timestamps and picks the affected step. That score measures routing to an authored cue. It does not test discovery of arbitrary speech, gestures or video content.

Time includes shared browser capture, the decision and any fresh verification. It excludes video production. Fixed method order, model warm-up and cached inputs affect the comparison. Local inference fees were US$0. Electricity, hardware and human time are excluded.

One fictional product, a limited English instruction grammar and synthetic defects cannot establish accuracy on unfamiliar sites. A fresh browser gives independent execution. It still uses the same guide grammar and file checks. A second implementation or external source of truth could expose shared errors. The small rules baseline and single-machine measurements limit claims about model superiority.
