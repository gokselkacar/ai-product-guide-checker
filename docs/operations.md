# Running the checker

## Local setup

The [README](../README.md) covers the first launch. Use `pnpm local` after setup. It can reuse a private Ollama process on 127.0.0.1:14578 and starts one if needed. It never pulls weights. If the process it starts exits, check `.local/ollama.log`. It leaves pre-existing services alone. The dashboard uses [127.0.0.1:7469](http://127.0.0.1:7469/) by default. Keep that address on the local machine.

- Use `pnpm dev` for the Vite development middleware. Use `pnpm build` again after changing the interface for `pnpm start` or `pnpm local`. Choose a second `GUIDE_PORT` if necessary.
- With missing weights the report and file checks can run. The app shows why it cannot propose wording. It never switches to a paid model.
- The original captures use a 1308 × 736 viewport, en-US formatting, UTC and Chromium. Font rendering can vary across machines. A different binary or model tag may change results.
- Run `pnpm check rename` to make one new record, or `pnpm check` to record all five. A new check supersedes the active record for that case. Previous records remain under `artifacts/runs`. See `latest-rename.json` for the current ID. Clear a stale warning by restarting the checker and rerunning the case.
- `GUIDE_DATA_DIR` changes the dashboard and run store. It is useful for rehearsal. The comparison and evaluation commands use the project's `artifacts` folder. Run a new evaluation with a new batch name.
- The local server trusts the owner of the machine. It is a single-reviewer tool for synthetic fixtures. Keep it off the public internet.

## Choose a model

The default is [Qwen3.5 4B](https://huggingface.co/Qwen/Qwen3.5-4B), about 3.97 GB in the measured Ollama package. The alternative is [Qwen3-VL 4B Instruct](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct), about 3.34 GB. The upstream model cards list Apache 2.0. Neither weights nor an Ollama binary are in the source archive.

With the private service running, install the alternative and repeat the five development examples.

```sh
pnpm model pull qwen3-vl:4b-instruct
pnpm compare
GUIDE_LOCAL_MODEL=qwen3-vl:4b-instruct pnpm check rename
```

The plain `qwen3-vl:4b` tag truncated replies during the local compatibility trial. The evaluated tag explicitly selects Instruct. To reproduce a saved study, compare the model digest in `freeze.json` to the installed digest. A matching tag alone is insufficient.

The adapter requires vision support. It uses [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs) and a 4,096-token context. The model receives the guide and two images plus the evidence allowed for the method. It provides a finding, a label, an affected step, a cited source and an explanation. The application validates the label and builds a controlled sentence. It does not let model output run commands, invent a selector or approve wording.

## Optional API experiments

The dashboard and n8n run locally. The [32-case vision study](vision.md) adds previously recorded OpenAI and Claude results. Its command-line runner sends only synthetic guide steps and two pre-click images per case. The dashboard cannot initiate hosted requests.

A separate [development comparison](../scripts/compare.ts) supports the [Responses API](https://developers.openai.com/api/docs/guides/structured-outputs). It sends the synthetic guide, two report images, control metadata and any file verdict for up to five development examples. It requests strict structured output, sets `store` to false and blocks redirects.

The five-example path was tested at the request boundary with networking disabled. Its results are separate from the scored experiments. There is no automatic fallback, API key field in the browser or generic key lookup.

| Explicit input | Meaning |
| --- | --- |
| `GUIDE_ALLOW_HOSTED=yes` | Required even with a project key present |
| `GUIDE_OPENAI_KEY` | A dedicated project secret supplied to the CLI process only |
| `GUIDE_MAX_CALLS` | An integer from 1 to 5 per invocation, including failed attempts |
| `GUIDE_OPENAI_MODEL` | Optional compatible model ID. The default is `gpt-5-mini` |
| `pnpm compare --hosted` | Run only after configuring the above and approving the use of credit |

Check the API organisation, its current [credit balance and eligibility](https://developers.openai.com/api/docs/guides/chatgpt-api-credits) and [model pricing](https://developers.openai.com/api/docs/models/gpt-5-mini) before enabling it. The tool cannot establish the available balance. A call limit cannot guarantee zero spend. Keep the switch off when fees are unacceptable.

The estimate for the default hosted model uses US$0.25 per million input tokens and US$2 per million output tokens at the time of the study. Each call allows up to 900 output tokens. Cached tokens, failed requests and credits can change the bill. Other models show an unknown fee. Results go to `artifacts/hosted.json` and stay out of the viewer. Never put a key in source, a shell command line, a recording or an exported archive.

## Checks

```sh
pnpm test
pnpm build
pnpm e2e
```

The first command includes real Chromium probes, file validation, policy failures and a test that stops the OpenAI request at the transport boundary. End-to-end tests start separate local servers, make isolated copies of the proof and exercise new model calls and both review decisions. They require Chromium, FFmpeg, the private Ollama service and the default weights. They leave the main review undecided.

## Export the replay

The paired player uses 16-second edits at 25 fps. The [cut list](../src/playback.ts) sets the frames, chapter markers and caption times on both sides. The dashboard and exporter share the files in `artifacts/playback/`. FFmpeg makes a cut the first time a recording needs one. The source archive includes these cuts for the five saved cases.

Open **Evidence** for both uncut 30-second recordings and the source captions. The verifier and the benchmark use the original timestamps. The short replay removes pauses and does not measure processing time.

The exporter needs all five current saved runs with model evidence, a completed evaluation matching the current checker and source captures for every case in the study. It strips review decisions, rejects stale data and writes a new folder under `artifacts`. It prints that folder’s name.

```sh
pnpm run export
pnpm audit-viewer artifacts/viewer-EXAMPLE
```

Replace the example path with the printed folder. Open `Guide-Checker.html` for the full offline replay or `Guide-Checker-Models.html` for the model comparison. To serve the static package on a local subpath, use the following in separate terminals after substituting that same folder.

```sh
python3 -m http.server 7481 --bind 127.0.0.1 --directory artifacts/viewer-EXAMPLE
```

```sh
pnpm audit-viewer http://127.0.0.1:7481/site/
```

The smoke test checks the initial video position, both players, the row comparison, CSV content, read-only review, trial controls and phone layout. For a second browser, install Playwright WebKit and prefix the audit with `BROWSER_ENGINE=webkit`.

Only the contents of `site/` belong in a future static hosting package, with `index.html` and `.nojekyll` at its root. Relative paths support project subfolders. Its JavaScript reads the recorded files. It cannot run a check, use an API key or record a decision. The source project, model files, n8n settings and local decision records stay private. Exporting files does not publish them.
