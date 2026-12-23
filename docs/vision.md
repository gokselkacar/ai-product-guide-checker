# Eight models, one Export guide

Claude Opus 5.6 cost about 51 times as much as GPT-6 Luna for the 32 returned answers. They made the same decisions in every case. So did the four other hosted models. All six read the screens correctly. None could see the eight broken files.

Both small local models made more visual errors. With the browser and file checks, both local systems got all 32 decisions right. Replay without a model got 30 right. It needed help with two unfamiliar button labels.

Keep the local checker as the default for this workflow. Luna was the lowest-cost hosted reader on this set. This was one synthetic app, tested on December 22, 2026. A new product or denser screens could separate models that tied here.

## What each score means

Every row covers the same 32 cases. Use **Evaluation**, then **Compare eight models**, or open `Guide-Checker-Models.html`. Select a cell to inspect the screenshots, original model reply and local result. The outlines help the reader. The models received unmarked images.

| System and evidence | Visible category | Action only | Original score | Bad files found | API cost in USD |
| --- | ---: | ---: | ---: | ---: | ---: |
| GPT-6.2 Sol with screenshots | 32 | 24 | 20 | 0/8 | $0.075672 |
| GPT-6.1 Terra with screenshots | 32 | 24 | 20 | 0/8 | $0.039715 |
| GPT-6 Luna with screenshots | 32 | 24 | 20 | 0/8 | $0.0044115 |
| Claude Haiku 5.5 with screenshots | 32 | 24 | 20 | 0/8 | $0.0077103 |
| Claude Sonnet 5.6 with screenshots | 32 | 24 | 20 | 0/8 | $0.136688 |
| Claude Opus 5.6 with screenshots | 32 | 24 | 20 | 0/8 | $0.225716 |
| Qwen3.5 4B with screenshots | 21 | 15 | 15 | 0/8 | $0 |
| Qwen3-VL 4B Instruct with screenshots | 20 | 15 | 15 | 0/8 | $0 |
| Qwen3.5 4B with controls, replay and file checks | n/a | 32 | 32 | 8/8 | $0 |
| Qwen3-VL 4B Instruct with controls, replay and file checks | n/a | 32 | 32 | 8/8 | $0 |
| Rules and replay without a model | n/a | 30 | 30 | 8/8 | $0 |

**Visible category** checks whether the model reported the correct screen change. An unchanged button over a bad file counts as unchanged. A renamed button over a bad file counts as renamed. Multiple candidates require an unsure answer. The six hosted models also transcribed all 24 single-button labels correctly. The category score does not grade every word of an explanation.

**Action only** asks whether the system chose the correct next step. All six hosted image runs missed four defective exports that looked unchanged. They proposed wording changes on four more defective exports where the label really had changed. The original prompt forbids guessing file contents. It has no route to declare a file defect, so 24 of 32 is the highest possible action count.

**Original score** uses the existing [grader](../evaluation/score.ts). For the four ambiguous cases, a correct decision requires both investigation and confirmation that the original guide step fails. The prompt asks models to say unsure when several buttons are present. The [screenshot policy](../evaluation/trial.ts) then leaves guide status unknown. The six hosted models correctly asked for review, yet the original score withheld those four points. The underlying 32-case benchmark remains unchanged.

**Add checks** reuses each saved screenshot answer with the recorded controls and file outcome, then applies the existing [replay policy](../agent/policy.ts). This separate calculation needs no API calls. It scores 32 for each hosted model and Qwen3-VL, and 31 for Qwen3.5. On R14, Qwen3.5 called a move unchanged, so the policy sent the case to investigation. The original verified systems above also supplied the extra evidence directly to the local models. Those runs had different model inputs.

## Three cases to inspect

- **R04** has identical pre-click images. In the export, the first day went from $484 to $497.50. The sixth went from $983 to $969.50. The weekly total stayed at $5,438. The checker re-added the source orders for each day.
- **R05** changed Get file to Download weekly CSV. The name was accurate. A fresh browser confirmed that the export moved an order from one day to another. The file failure blocked the draft.
- **R20** shows Get CSV and Save filtered CSV. The six hosted models asked for review. Qwen3.5 selected Get CSV. That instruction downloaded a valid file, but the screenshot supplied no basis for picking it over the other button.

Each hosted model proposed ten edits. The independent reader verified all six eligible drafts and blocked the four involving bad files. No human approved an edit during evaluation. A successful download alone cannot establish intent.

## Cost and delivery

| Model | Initial replies | Recovered | Input tokens | Output tokens | Median time | Mean time |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| GPT-6.2 Sol | 32/32 | None | 29,756 | 1,616 | 1.90 s | 2.05 s |
| GPT-6.1 Terra | 32/32 | None | 29,180 | 2,107 | 1.94 s | 4.66 s |
| GPT-6 Luna | 32/32 | None | 29,180 | 2,987 | 1.52 s | 1.77 s |
| Claude Haiku 5.5 | 31/32 | R15 | 43,858 | 6,649 | 1.52 s | 1.58 s |
| Claude Sonnet 5.6 | 32/32 | None | 44,914 | 4,686 | 1.61 s | 1.63 s |
| Claude Opus 5.6 | 32/32 | None | 44,914 | 2,303 | 1.71 s | 1.82 s |

Of 192 initial requests, 191 returned an answer. The first Haiku request for R15 returned no response. The runner kept its request hash and start time. A single retry used the same payload and classified the colour change correctly. No received answer was replaced. The matched comparison uses one delivered answer per model and case. Haiku got 31 of 31 visible categories, 23 actions and 19 original scores correct on the cases that returned the first time.

The 96 OpenAI replies used 94,826 tokens and cost $0.1197985 at [OpenAI standard rates](https://developers.openai.com/api/docs/pricing). Applying [Anthropic standard rates](https://platform.claude.com/docs/en/about-claude/pricing) to the 147,324 tokens in 96 Claude replies gives $0.3701143. Combined, the 192 replies account for $0.4899128. There was no usage receipt for the unanswered request. A conservative $0.003072 allowance covers 8,192 input tokens at Haiku's short cache write rate and a full 4,096-token response. That allowance is separate from measured usage.

No reply reported cache reads or writes. Output tokens include reasoning. The estimate for 32 GPT-6.3 Astra calls at Sol's token counts is $0.30. Astra was not tested. Token counts vary by model.

Times include image preparation and network delays, ending at the first decision. They exclude browser capture, later checks and the unconfirmed attempt. The runner processed requests sequentially. Some slow replies raised Terra's mean. Haiku and Luna differed by just 8 ms at the median. This experiment cannot establish a general speed ranking. Local API fees exclude hardware, electricity and reviewer time.

## Controlled inputs

Every API request contained the same four guide steps and two 654 × 368 pre-click images from the Qwen3.5 study. Both providers received the same instructions and answer schema. The runner withheld controls, downloaded files, answer keys, case identifiers, previous responses and tool access. Within each provider only the model identifier changed.

OpenAI used the [Responses API](https://developers.openai.com/api/docs/guides/structured-outputs), high image detail, strict structured output and `store: false`. Claude used the [Messages API](https://platform.claude.com/docs/en/api/messages/create), adaptive thinking and [structured JSON](https://platform.claude.com/docs/en/build-with-claude/structured-outputs). The runner requested standard processing, high effort and a 4,096-token output limit on both. The providers implement effort and image processing differently.

The comparison uses the first local round. Local runs used fixed seeds and disabled thinking. The two local studies used the same fixtures. Two pairs differed slightly between captures and only R26 differed after resizing. A check with common captures preserved the original decisions. See [the local protocol](evaluation.md).

## Verify without an API key

The Python script uses the standard library. It reconstructs the expected visual categories from controls and pixel differences, sums the original orders, checks the files and recounts 352 decisions and 192 response records. It also checks the delivery history and prices.

```sh
python3 scripts/recount-vision.py
```

With project dependencies and Chromium installed, the following commands rebuild the request hashes, validate the original answers and replay the proposed edits locally. They make no hosted calls.

```sh
node --import tsx scripts/run-vision.ts sol terra luna haiku sonnet opus
node --import tsx scripts/grade-vision.ts
python3 scripts/recount-vision.py
```

The six `*-pictures` folders in `artifacts/evaluation` contain the request plans, response records and trial logs. The file `vision-results.json` contains the combined scores. The comparison CSV records the original action, visual finding, replay result, decision time, API fee and delivery status for each row.

The local app can only read the saved comparison. A separate CLI handles new API work. Live runs require explicit approval, a credit check, `GUIDE_ALLOW_HOSTED=yes`, one provider per invocation, a key on standard input and explicit models after `--send-32`. The runner skips answered cases and preserves unresolved attempts. Only a separately authorized `--retry-missing` invocation can retry a missing Claude response once after the initial pass. Its local estimate cannot enforce account billing limits.
