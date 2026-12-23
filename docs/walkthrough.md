# Demonstrate a release review

Start with **Guide-Checker.html** for a recorded demo. Use the local dashboard for a new check or a real decision. Both use the same synthetic Rillmark reports.

## Let the viewer predict the outcome

The recorded viewer starts at step 3 with a question. Would you trust this export? Pause long enough to compare the reports.

Choose **Watch all 16s** for all four steps. On a phone, the button sits above the question. The first press of **Play** or the space bar also starts at 00:00. Pause or choose a chapter and Play continues there. To ask for a prediction before the reveal, pause at Export.

The [edit](../src/playback.ts) cuts the same pauses from both recordings at normal speed. The review screen shows Export at 00:09 to 00:12 in the edited replay and 00:18 to 00:22 in the original tutorial. **Evidence** keeps the full clips, original frame numbers and captions.

Choose **Yes, I’d trust it** or **Check the files**. Both paths show the actual downloads. Select **Inspect row 4** and point to December 10. Both files contain 22 orders and $820 for that day, but v1.9 says East. The row number excludes the CSV header. Download either CSV to inspect the bytes.

The product made the error. The guide still asks for West. Open **Evidence** in the file comparison to read the model answer next to the independent file check.

## Show a correction that works

Select **See a guide edit**. The local app starts here by default. The left capture shows Export. The right one shows Download CSV. Use the centre control to drag across the captures or select **Pixel diff**. Press Space to play or pause away from other controls. Use the step buttons or the linked timeline to seek.

Open **Review edit**. In the original tutorial, step 3 starts at 00:18, frame 450 at 25 fps. The old caption and frame need separate updates. A fresh browser followed “Choose Download CSV.” and verified all seven dates, regions, counts and amounts. It did not reuse the first file.

The recorded viewer cannot approve an edit. In the local dashboard, **Approve wording** saves a decision and a revised article. **Reject** saves a rejection. To repeat the exercise, choose **Run check** and make a new run. Use a separate data folder for rehearsal if the current decision matters.

```sh
GUIDE_DATA_DIR="$PWD/.local/rehearsal" GUIDE_PORT=7470 pnpm start
```

This starts an empty dashboard at [the rehearsal address](http://127.0.0.1:7470/). Choose a free port and start the model first. Never copy a decision between runs.

## Show why the model choice matters

Under **Cases**, select **Colour change**. The image difference is larger than the rename, but the original sentence still works. Then open **Evaluation** and **Case results**. Switch the filter to **All cases**. Use the case ID to open the evidence.

| Case | What to compare |
| --- | --- |
| R04 | Two daily amounts changed while the weekly total stayed the same. Switch from A to C to see the failed file check. |
| R14 | The guide specifies the top right. The button moved to the bottom left. Removing the location makes the step work. |
| R20 | A guessed label downloaded a valid file. The full checker saw two candidates and held the edit. |
| R17 | The model supported “Get sales data”. The fixed dictionary in method D requested investigation. |

The method selector changes what the checker could use. The viewer still shows the underlying evidence so the audience can check its work. The model selector at the top of Evaluation switches checkpoints. Each trial shows the model’s answer or a validation error, the decision, and any verification result.

## Follow the code

1. [Rillmark](../demo/host.ts) serves both releases on loopback. Its report code creates a CSV from fictional orders.
2. [Capture](../agent/capture.ts) opens the reports, records screenshots and accessible names, and follows the article. When exactly one candidate remains, a separate diagnostic click tests it without changing the original step result.
3. [The file contract](../agent/contract.ts) totals the source orders by date and selected region using integer cents. It checks the header, records, dates, counts and amounts. A matching filename or weekly total cannot establish correctness.
4. [The model adapter](../agent/model.ts) sends two scaled images and the evidence allowed for the selected method. A strict schema restricts citations. [The decision code](../agent/policy.ts) requires an exact supported label before proposing a sentence.
5. [The reader](../agent/reader.ts) receives a page address, the revised guide and the source orders. It starts a new Chromium process, resolves the words itself and downloads again. It shares the CSV contract with capture, so a bug in that contract can affect both checks.
6. [The run store](../server/runs.ts) binds evidence to its build, run and proposed words. An outdated, damaged, failed or already decided draft cannot be accepted. The file hashes detect changes on disk. They are not signatures or multi-user authentication.

The evidence drawer uses direct observation, verified by replay and unresolved to describe the support for a decision. The app does not assign made-up certainty percentages.

## Trace the n8n handoff

The optional exercises use a Node 24 CLI, a local SQLite database, a temporary loopback server and a separate evidence folder per exercise. On the original setup they are installed. Elsewhere, use Node 24 with npm, Python, native build tools and matching Node headers. The setup script builds SQLite locally. Run one exercise at a time.

```sh
pnpm workflows --install
pnpm workflows rename
pnpm workflows wrong
pnpm workflows colour
pnpm workflows missing
pnpm workflows control
```

The [first workflow](../workflows/capture.json) starts manually and records the previous and current versions. It returns a run ID. A webhook node is included for local study and stays inactive. The [second workflow](../workflows/review.json) asks for the single pending run, proposes, verifies, then branches. The exercise checks that both IDs agree. It refuses an ambiguous handoff. Neither workflow calls the review endpoint.

Inspect the [five measured routes](workflow-results.json). For a new exercise, the local pointer `.local/n8n/latest-rename.json` identifies the job folder. Inspect `capture-run.log`, `review-run.log` and `proof/runs/<id>/run.json` there. Local n8n settings and logs stay out of exports.

The CLI uses [n8n Community Edition](https://docs.n8n.io/n8n-community-license/). Its source-available licence has conditions. The checker can run without n8n.
