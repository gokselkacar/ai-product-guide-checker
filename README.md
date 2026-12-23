# AI Product Guide Checker

A release can break a guide without changing a single visible pixel. This app checks one job in Rillmark, a fictional reporting tool. Can a reader still export a week of West sales?

![Two captured releases with the original Export button and the replacement Download CSV button outlined at step three](docs/replay.png)

In one release the two reports look identical. Both downloads have seven rows, 128 orders and $4,820 in sales. Open the files and inspect December 10. The new export includes an East row. Changing the guide would hide a product defect.

In another release, Export became Download CSV. A local vision model identifies the new label. A second browser reads the proposed sentence, opens the report and checks a new file against the original orders. Only a person can accept the wording.

## Try it

**[Check the files in your browser](https://gokselkacar.github.io/how-i-work/guide-checker/)** · [Read the walkthrough](docs/walkthrough.md) · [Compare local and hosted models](https://gokselkacar.github.io/how-i-work/comparison/#guide)

I used a fictional product so the examples can run without customer records. The browser demo replays saved checks. It runs no model and saves no approval.

Choose **Check the files**, **Inspect row 4**, then **See a guide edit**. Open **Evaluation** and **Compare eight models** to see the original tests. The December 23 follow-up uses the same 32 cases. It keeps the screenshot score separate from the result after the workflow checked the files.

To build a standalone copy after setup, run `pnpm run export`. The command prints a folder with `Guide-Checker.html` and a separate model comparison. The source includes five recorded examples, two local studies, three OpenAI runs, three Claude runs and a separate pilot.

To start the dashboard with the saved results, use Node 22.19 or later and pnpm 10.20.0 in the project root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Open [the local checker](http://127.0.0.1:7469/). After setup, `pnpm local` starts the private model service when needed and opens the same server. Stop it with Control-C. If the server already runs, use its existing tab. For another port, set `GUIDE_PORT`.

### Run a new check

Install Ollama and FFmpeg with `ffprobe` and `libx264`. The first model and browser downloads require a connection. Leave this terminal running.

```sh
pnpm exec playwright install --only-shell chromium
pnpm model
```

In a second terminal in the same folder, run the following. If the dashboard already runs, skip `pnpm start` and refresh the page.

```sh
pnpm model pull qwen3.5:4b
pnpm check
pnpm build
pnpm start
```

Choose **Run check** to repeat a single case. The app listens on 127.0.0.1. Its Ollama process uses port 14578 and stores weights in `$HOME/LocalOnly/ai-product-guide-checker/models`. Set `GUIDE_MODEL_DIR` before starting it to use a different location.

| Case | What to inspect | Decision |
| --- | --- | --- |
| New label | At 00:09 in the replay, Export became Download CSV | Review the verified sentence |
| Wrong file | At 00:12 in the replay, data row 4 has the wrong region | Report a product defect |
| Colour change | 16,670 pixels changed and the original step still worked | Keep the guide |
| Missing button | There is no target for step 3 | Stop and investigate |
| Unchanged | The screen and file both match | Keep the guide |

The opening frame previews Export. Press **Play** to start at 00:00. After a pause or a jump to another step, Play continues from that point. **Watch all 16s** always starts over. **Evidence** opens the original 30-second clips and captions. The wording review shows Export at 00:09 in the edited replay and 00:18 in the original tutorial, frame 450.

The reviewer can save an approved copy of the article. The original guide, screenshots, captions and videos stay intact. A rerun creates a new record. Any old decision stays with its original evidence.

## What the models contributed

On 32 synthetic cases, both local checkpoints gave the same **system** scores on the first run. The original score requires the right action. For an ambiguous guide it also requires confirmation that the original step fails.

| Evidence available at decision time | Correct decisions |
| --- | ---: |
| A · Guide and two screenshots | 15 / 32 |
| B · A plus accessible controls | 24 / 32 |
| C · B plus replay and file checks | 32 / 32 |
| D · Replay with a small label dictionary and no model | 30 / 32 |

Both replay methods found all eight bad files and all four missing buttons. The model helped with two unfamiliar labels. Neither model identified a bad download in its own answers, even when given the file verdict. The file validator blocked the edits. These results cover one synthetic product.

The [hosted comparison](docs/vision.md) tested three GPT and three Claude models. Each classified 32 of 32 screen pairs correctly. Each chose 24 correct actions and scored 20 on the original rule. Eight faulty files were invisible, and four ambiguous cases required proof that the old step failed. Applying the saved controls and file checks to the same answers gave 32 of 32.

To see why the distinction matters, open **Evaluation**, then **Case results**. Compare A and C on R20. A screenshot-based guess can pass a real download check while the intended action is still unclear.

## Further reading

- [Demonstrate a release review](docs/walkthrough.md) covers the evidence, approval gate and the two n8n exercises.
- [Recount and repeat the study](docs/evaluation.md) explains the pilot, model choice, methods, measurements and limits.
- [Compare eight vision models](docs/vision.md) separates visual recognition, action choice, execution and API costs on the same 32 cases.
- [Run locally or try the optional API](docs/operations.md) covers setup details, model selection, costs and the offline export.

The app uses synthetic orders only. It supports the four-step English export guide and indexed recordings created from the browser. It does not accept arbitrary sites, customer documents or unlabelled videos.
