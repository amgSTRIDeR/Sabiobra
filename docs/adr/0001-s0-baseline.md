# ADR 0001: S0 walking skeleton baseline

- Status: Accepted; historical baseline on a local model, which ADR 0004 removed
- Date: 2026-12-03

## Context

S0 ends when the chain `Browser DOM → Local LLM → Validated JSON → Side Panel` works on three fixture postings (`docs/implementation-plan.md`). The plan asks to record the browser, OS, model, parameters and latency of that first working chain, so that later stages have a baseline to compare against.

## Environment

| Item | Value |
| --- | --- |
| Browser | Chrome 158.0.8127.107 (Official Build), x86_64 |
| OS | Linux Mint 22.3 |
| GPU | NVIDIA GeForce RTX 3060, 12 GB |
| Runtime | Ollama as a systemd service on `127.0.0.1:11434`; version not recorded yet |
| Model | `qwen3:8b`, fully on the GPU (`ollama ps`: 100% GPU, 6.3 GB, context 8192) |
| Ollama configuration | `OLLAMA_ORIGINS` set to the exact extension origin through a systemd drop-in; `OLLAMA_NO_CLOUD=1` added to the same drop-in, not yet confirmed in the server log |

## Parameters

- Request: `POST /api/chat`, `stream: false`, `think: false`, `format` = JSON Schema of the answer, `temperature: 0`, `num_predict: 2048`, `num_ctx: 8192`; 300 s overall timeout.
- Capture limits: 300 blocks, 2,000 characters per block, 12,000 characters in total.
- Prompt `job-analyzer.extract`: version 0.1.0, then 0.2.0 (answer schema shown in the prompt, input key `pageTitle`, clearer instructions).
- Validation: Zod schema, every cited block must exist, and a title is kept only if a cited block contains its text.

## Results

Fixtures: `tests/fixtures/job-postings/`, labels in `*.expected.json` (17 requirements in total). Latency is the time shown in the Side Panel, one run per page, end to end including the request to Ollama.

| Prompt | Fixture | Title | Requirements found | Wrong items | Latency |
| --- | --- | --- | --- | --- | --- |
| 0.1.0 | backend-engineer | missing | 4 / 6 | — | 5.7 s |
| 0.1.0 | data-analyst | missing | 6 / 6 | — | 3.1 s |
| 0.1.0 | product-designer | missing | 4 / 5 | 1 | 3.1 s |
| 0.2.0 | backend-engineer | correct | 6 / 6 | — | 3.3 s |
| 0.2.0 | data-analyst | correct | 6 / 6 | — | 3.4 s |
| 0.2.0 | product-designer | correct | 4 / 5 | 1 | 4.8 s |

With prompt 0.2.0: titles 3 / 3, requirements 16 / 17, one wrong requirement, importance correct for every matched requirement. Selection mode on `data-analyst` (8 selected blocks, title not selected): 6 / 6 requirements in 7.3 s; the title was taken from the tab title and cited a block that does not contain it, which the title check now rejects.

Three fixtures and single runs give no statistically meaningful precision or recall; these numbers are a smoke baseline, not an evaluation against `PROJECT.md` §15.2.

## Findings

- **Ollama sees the schema only as a grammar.** With 0.1.0 the model returned no title on any page; showing the JSON Schema in the prompt fixed it. Structured prompts must describe the answer in text, not only through `format`.
- **Origin check.** Chrome sends no `Origin` on an extension's `GET` but does on `POST`, so the health check passed while `/api/chat` returned 403. The health check now probes with a `POST`.
- **Known model errors (8B), left for S1 evals:** an explicit non-requirement ("We don't require a degree") listed as a requirement; a sentence with two requirements not split; lead-ins such as "You have" and "Bonus points if" kept; a word added to a requirement ("Advanced SQL Experience"). Reworded requirements cannot yet be checked against their source.
- **Development loop.** After `pnpm build` the extension must be reloaded in `chrome://extensions`; a run on a stale build returned the previous prompt's answers.

## Decision

- Prompt `job-analyzer.extract` 0.2.0 with `qwen3:8b` on the parameters above is the baseline for S1.
- Prompt tuning for the known errors waits for the S1 fixture set (10 postings) and measured evals, to avoid fitting three pages.
- Open S0 items: the network locality check, and the Ollama version in this record. The development manifest `key` is deferred to the start of S2.

## Consequences

The S0 exit criterion is met on three fixtures. Later prompt or model changes are compared with the table above on the same fixtures before the larger S1 set exists.

## Update: prompt 0.3.0 (S1)

- `job-analyzer.extract` 0.3.0 also extracts company, work mode, location, employment type, schedule, salary and eligibility conditions, and gives each requirement a category. Duties and team practices are excluded explicitly: on a long real posting, 0.2.0 listed 12 of them as requirements.
- The run instruction is no longer sent to extraction; it belongs to the matching stage.
- Limits rise to `num_predict: 3072` and `num_ctx: 12288`: a long posting with about 30 requirements and the new fields needs about 3k output tokens. On the 12 GB GPU above this is no concern; GPUs with 8 GB or less may need a smaller model or limits, to be measured in S1 evals.
- The fourth fixture `full-stack-engineer` covers duties and practices mixed with qualifications and hiring limited to two countries. With 0.3.0 it gave: title correct; all six facts correct and cited; eligibility 3 / 3; requirements 9 / 9 with no duty, practice or benefit among them; 15.6 s. The three stack items without a stated importance came back as `required` instead of the labelled `unclear`, and "are a plus" stayed in one requirement text. The other three fixtures are not yet measured with 0.3.0.

## Update: first automated eval (S1)

`pnpm eval` in the one-off `eval` container, prompt `job-analyzer.extract` 0.3.0, `qwen3:8b`, five fixtures:

| Fixture | Title | Requirements | Importance | Not requirements | Unexpected | Eligibility | Time |
| --- | --- | --- | --- | --- | --- | --- | --- |
| backend-engineer | correct | 4 / 6 | 4 / 4 | 0 | 0 | — | 10.4 s |
| data-analyst | correct | 6 / 6 | 6 / 6 | 0 | 0 | — | 6.3 s |
| full-stack-engineer | correct | 9 / 9 | 6 / 9 | 0 | 0 | 3 / 3 | 14.1 s |
| linkedin-style | correct | 10 / 10 | 5 / 10 | 0 | 0 | 1 / 1 | 12.5 s |
| product-designer | correct | 5 / 5 | 4 / 5 | 0 | 1 | — | 8.4 s |

No duty, team practice or trait was extracted as a requirement, including the job-board layout that failed on a real posting before the capture fix. Open: two requirements lost on `backend-engineer` (6 / 6 with 0.2.0), and importance of stack items without a stated importance. The importance column of this run credited only the first item citing a block; the scorer now credits any item citing it.

## Update: prompt 0.4.0 and 0.5.0

- 0.4.0 treats requirements listed without a qualifier, such as a tech stack, as `required` (an `unclear` requirement weighs nothing in the score, so the core stack would not count), and splits a sentence with a required and a preferred part. The fixtures were relabelled to match. Eval: importance 33 / 34; `backend-engineer` lost both nice-to-have items in two of three runs; `linkedin-style` kept "SaaS product experience preferred" inside a required item.
- 0.5.0 makes nice-to-have items explicit and leaves out only what the posting says a candidate does not need; the old wording "anything the posting says is not required" let the model drop the whole nice-to-have list. Not yet measured.
- Runs vary slightly even at temperature 0; judge a prompt change on repeated runs.

## Update: prompt 0.5.1 on `qwen3:8b`

One run, six fixtures (C2 page cleanup and prompt 0.5.1, which also leaves out personality traits):

| Fixture | Title | Requirements | Importance | Not requirements | Unexpected | Eligibility | Time |
| --- | --- | --- | --- | --- | --- | --- | --- |
| backend-engineer | correct | 4 / 6 | 4 / 4 | 0 | 0 | — | 17.5 s |
| data-analyst | correct | 6 / 6 | 6 / 6 | 0 | 0 | — | 9.5 s |
| full-stack-engineer | correct | 9 / 9 | 9 / 9 | 0 | 0 | 3 / 3 | 14.8 s |
| job-board-noise | correct | 5 / 5 | 5 / 5 | 0 | 0 | 2 / 2 | 10.3 s |
| linkedin-style | correct | 10 / 10 | 8 / 10 | 0 | 0 | 1 / 1 | 13.2 s |
| product-designer | correct | 5 / 5 | 5 / 5 | 0 | 1 | — | 8.5 s |

- The trait wording costs nothing here: no requirement is lost to it, and no duty, practice or trait is extracted.
- `backend-engineer` still loses both nice-to-have items ("Experience with Kubernetes", "Background in time-series forecasting"), as with 0.3.0 and 0.4.0. The explicit nice-to-have wording of 0.5.0 does not fix this on `qwen3:8b`; `claude-haiku-5-5` extracts both.
- `linkedin-style` importance: "SaaS product experience" marked required instead of preferred, and "TypeScript and Node.js" not marked required.
- The input token counts (about 1.8k against about 5k on Claude) look like Ollama reporting only the prompt tokens it evaluated, without the part reused from its cache; `promptTokens` is meant to include cached tokens. To check.
