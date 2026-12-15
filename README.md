# Sabiobra

A Chrome extension that helps with job applications. It reads a job posting, checks whether the job fits you, and prepares what the application needs from your own documents: a tailored CV in your CV's design, a cover letter or a message to the recruiter.

> **Status:** early development. Job analysis works end to end; CV tailoring, letters, configurable skills and form autofill are in progress. See [the implementation plan](docs/implementation-plan.md).

## What it does

- **Analyses a job** from the whole page or a selected fragment: extracts requirements with their sources, checks the job's legal and geographic conditions against what you wrote about yourself, checks your criteria (dealbreakers first, with early exit) and matches the requirements to your experience. The verdict and the score are computed by code, not by the model, and every result cites the posting.
- **Reads your CV and cover letter PDFs** into structure and measured style, and renders them anew in the same design. Tailoring changes wording through checked operations; employers, titles, dates, degrees and certificates cannot change.
- **Shows the cost of each run**: requests, tokens with the cached part, and an approximate price per step.

Planned: skills you configure (analyse, CV, cover letter, email or message, in any combination, with your own instruction), "suggest a skill" for the current page, and form autofill from a saved form card with approval of every field.

## How it works

```mermaid
flowchart LR
    Page[Job page] -->|visible text, no HTML| Panel[Side Panel]
    Panel -->|bounded prompt| Claude[Claude API]
    Claude -->|JSON answer| Checks[Schema and fact checks in code]
    Checks --> Panel
```

- **The model proposes, code decides.** Every answer is validated against a JSON Schema and checked by code; a citation that does not exist in the page is not accepted as evidence.
- **No tool calling.** Each capability is a fixed pipeline; page content is passed as delimited data and cannot steer the extension.
- **Your data goes only to the model provider you configure**, with your own API key. There is no backend and no telemetry. Settings and documents stay in the browser's extension storage.
- **Minimal permissions.** The extension reads a tab only after you click its icon, and asks for each extra origin (the Claude API, a form frame) one at a time.

Design decisions are recorded in [`docs/adr/`](docs/adr), and the full specification is in [`PROJECT.md`](PROJECT.md).

## Getting started

Requirements: Chrome desktop, Node.js 24+, pnpm through Corepack, and a [Claude API key](https://console.anthropic.com/).

```sh
corepack enable pnpm
pnpm install
pnpm build
```

1. Open `chrome://extensions`, turn on **Developer mode** and choose **Load unpacked** with `apps/extension/.output/chrome-mv3`.
2. Open a job posting and click the Sabiobra icon: the side panel opens and reads the tab.
3. In **Model**, save your Claude API key (Chrome asks to allow `api.anthropic.com`) and choose a model; `claude-haiku-5-5` is recommended.
4. Optionally write **About me** and your criteria, then click **Analyze job** or **Check fit**.

A dev container (`.devcontainer/`) provides the same toolchain; Chrome runs on the host and loads the build from the mounted folder.

## Development

| Command | Does |
| --- | --- |
| `pnpm dev` | WXT dev server with hot reload |
| `pnpm build` | Production build of the extension |
| `pnpm test` | Unit and integration tests; every provider is mocked, nothing leaves the machine |
| `pnpm typecheck` | TypeScript in every package |
| `pnpm lint` / `pnpm format` | Biome lint and format check / fix |
| `pnpm eval` | LLM evals on synthetic fixtures against a real model (costs money; see `PROJECT.md` §14.1) |

```text
apps/extension/        Chrome extension: side panel, options page, content scripts
packages/contracts/    Zod schemas, errors and the provider contract
packages/llm/          Claude and OpenAI-compatible providers
packages/skill-sdk/    Prompt assembly and structured generation with one repair attempt
packages/skills/       job-analyzer, cv-builder
packages/documents/    PDF reading and rendering
packages/browser-tools/ Page capture
tests/fixtures/        Synthetic job postings and fit scenarios
```

Work is test-first, and CI runs lint, typecheck, tests and build on every push. Fixtures are synthetic; real CVs never enter the repository.

## License

[FSL-1.1-MIT](LICENSE.md): you may use, modify and share the code for any purpose except a competing product or service; each version becomes MIT two years after its release. The bundled Liberation Sans fonts are under the [SIL Open Font License 1.1](packages/documents/fonts/LICENSE-LiberationSans.txt).
