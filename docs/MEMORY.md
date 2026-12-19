# Shared memory, code graph, and extra skills (Docker)

The Docker deployment gives every agent (the OpenHands agent and ACP agents
such as Claude Code) the same long-term memory, a code knowledge graph, and a
set of extra skills.

## Memory: Qdrant

`docker/compose.yml` runs a [Qdrant](https://qdrant.tech) container next to
Agent Canvas. It is only reachable from the compose network, and its data lives
in the `qdrant-data` volume.

At startup the container registers the `qdrant_memory` MCP server
([mcp-server-qdrant](https://github.com/qdrant/mcp-server-qdrant)) with the
Agent Server, which forwards it to every agent. Agents get two tools:

- `qdrant-find`: semantic search over saved notes.
- `qdrant-store`: save a note.

The `qdrant-memory` skill tells agents when to recall and what to store.

- Embeddings are computed locally with FastEmbed
  (`sentence-transformers/all-MiniLM-L6-v2`). No API key is needed. The model is
  downloaded once, on first use, into the state volume.
- The registration only runs when the entry doesn't exist yet. Edit or disable
  it in Canvas → Settings → MCP, and that choice is kept.
- To turn memory off, set `QDRANT_URL=` (empty) in `.env`, and remove the
  `qdrant_memory` entry in Settings → MCP.
- Options in `.env`: `MEMORY_COLLECTION` (default `agent-memory`) and
  `MEMORY_EMBEDDING_MODEL`. Changing the model needs a new collection, because
  vector sizes differ.

### Automatic conversation summaries

Besides what agents save themselves, a watcher in the container stores one
note per finished conversation turn: the title, the prompt for that turn, the agent's
final answer (shortened), and the working directory. Notes are tagged
`type: conversation-summary` and `source: auto`. A conversation that continues
gets a new note for each finished turn, including turns that finish between
polls or produce the same answer. Running turns are not stored as outcomes.

On the first start it summarizes the 20 most recent conversations
(`MEMORY_SUMMARY_BACKFILL`) and skips older ones. Turn it off with
`MEMORY_AUTO_SUMMARY=false`.

### Automatic recall

In Docker, the entrypoint installs the managed memory hook into
`~/.openhands/hooks.json` before starting the Agent Server. Agent Server 1.71.1
loads `{workspace}/.openhands/hooks.json` and `~/.openhands/hooks.json`; it does
not read `OH_MANAGED_HOOKS_FILE` directly. The hook retrieves matching lessons
and finished-turn summaries before each OpenHands or ACP turn, excludes other
workspaces, private Telegram topics and the current conversation, and supplies
at most three excerpts as historical reference. Global lessons are included;
global stack release docs are not. If Qdrant is unavailable, the prompt
proceeds. Set `MEMORY_AUTO_RECALL=false` in `docker/.env` to turn this off.
When the workspace has no code repo, set `GRAPHIFY_AUTO_BUILD=false` to avoid
repeated graph-build attempts.

With an Agent Server build that supports `OH_USER_PROMPT_QUEUE=true`, each
conversation keeps its pending prompts in its persisted conversation directory.
The server recovers those prompts in submission order after a restart. A user
pause or pending confirmation still requires user input. Back up the OpenHands
state volume to retain pending prompts.

For Docker, set `OH_USER_PROMPT_QUEUE=true` in `docker/.env` and rebuild the
image. Compose passes that value to the frontend build as
`VITE_USER_PROMPT_QUEUE`, so the server and its queue controls enable
together. The released Agent Server may not contain durable queue support. Set
`AGENT_SERVER_SDK_VERSION`, `AGENT_SERVER_SDK_GIT_REPO`, and
`AGENT_SERVER_SDK_GIT_REF` to build every SDK package from one queue-capable
revision, and set
`OH_AGENT_SERVER_USE_PYTHON=true` so the image runs that installed Python
server. On Agent
Server builds with queue management, Canvas reads the waiting messages from
the selected local conversation. Send with Cmd or Ctrl + Enter or the send
button. The queue above the composer lets you reorder or remove waiting
messages. A message already being processed can be interrupted with the
conversation's Stop control.

Back up memory with the other volumes:

```bash
docker run --rm -v agent-canvas_qdrant-data:/d -v $PWD:/b alpine tar czf /b/qdrant.tgz -C /d .
```

### Always connected

Every agent gets a memory protocol and the rules learned from feedback. This
includes agents started from Telegram, agents opened in the OpenHands UI, and
Claude Code (ACP) agents. The protocol is installed in two places:

- `~/.agents/skills/team-memory.md`. OpenHands loads a plain `.md` without
  triggers as permanent context.
- A managed block in `$CLAUDE_CONFIG_DIR/CLAUDE.md`. The rest of that file is
  left as it is.

The bridge rewrites both when a rule is added or removed. The memory watcher
installs them at startup, even without Telegram.

The protocol has three steps:

1. **At the start**, the agent runs `memory_search` on the task and reads the
   code graph with `graph_report`.
2. **While working**, it runs `memory_ingest` on any data you hand it.
3. **At the end**, it saves 1 to 3 durable lessons with `memory_learn`.

At startup the container keeps the workspace-aware `knowledge` MCP enabled.
The legacy raw `qdrant_memory` entry is disabled by default because
`qdrant-find` bypasses the workspace filter and costs more tokens; set
`MEMORY_LEGACY_QDRANT_MCP=true` to expose it. An entry that was disabled in
Settings → MCP is switched back on for `knowledge`; set
`MEMORY_ALWAYS_ON=false` to keep a "disabled" choice.

### Separated memory: topic, workspace, folder

Every note records where it belongs:

| Field                | Value                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `metadata.scope`     | The Telegram chat or forum topic (`-100…` or `-100…:7`). Empty for notes shared by the whole workspace, such as project docs and OpenHands UI conversations. |
| `metadata.workspace` | The repository root of the working folder, or the folder itself when it isn't a repository.                                                                  |
| `metadata.folder`    | The working folder.                                                                                                                                          |

`memory_search` (and `/memoria buscar`) looks at one level:

| Level            | What it searches                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| `tema` (default) | This workspace: the notes of this chat or topic, plus what the workspace shares. Other topics are never mixed in. |
| `carpeta`        | This folder only.                                                                                                 |
| `workspace`      | The whole repository, across topics.                                                                              |
| `todo`           | Everything. Use it only when asked.                                                                               |

Global notes have no workspace. They are the stack docs and any data added
to the [memory service](#memory-service) without a workspace. These notes
are shared knowledge, so `tema` and `workspace` searches include them too.

The search is hybrid. It combines two searches and fuses their rankings:

- **Semantic:** `qdrant-find` with FastEmbed finds notes by meaning.
- **Keywords:** Qdrant's full-text index on the note text finds exact words,
  such as versions, error codes and names.

So "Go 1.27 release notes" finds the Go notes even when other docs have far
more chunks. The full-text index is created on its own the first time.

Agents pass `path` (their working folder) and `scope` (given in the task by
the bridge) to `memory_search`, `memory_learn` and `memory_ingest`. Plain
`qdrant-find` still works, and it now accepts a `query_filter`
(`QDRANT_ALLOW_ARBITRARY_FILTER`), but without a filter it searches every
project.

Notes stored before this change are placed once at startup. The watcher
works out each note's workspace from its working dir, its source path or its
project name. Guardrails and skills stay global, because they are quality
rules.

### The `knowledge` MCP server

`scripts/knowledge-mcp.mjs` is registered for all agents next to
`qdrant_memory`, and uses the same Qdrant collection and embeddings.

| Tool            | What it does                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------- |
| `graph_report`  | Returns the project's graphify report, and builds the graph first if it's missing.                                   |
| `graph_query`   | Bounded structural question over the graph; use before broad grep/read loops.                                        |
| `graph_explain` | Explains one node and its neighbors.                                                                                 |
| `graph_path`    | Shows how A reaches B in the code graph.                                                                             |
| `graph_affected` | Reverse traversal: what a change can impact.                                                                        |
| `graph_god_nodes` | Most connected architecture hubs.                                                                                   |
| `graph_update`  | Re-indexes the code graph (code only, no LLM).                                                                       |
| `memory_search` | Searches the memory of this topic, workspace or folder (see above).                                                  |
| `memory_ingest` | Ingests a file, a folder or a public URL into the caller's workspace. Re-ingesting a source replaces its old chunks. |
| `memory_learn`  | Saves a lesson for this workspace and topic.                                                                         |
| `memory_status` | Counts the notes per kind, for one workspace when given a `path`.                                                    |

`memory_ingest` follows these rules:

- It only reads files under `KNOWLEDGE_ROOTS` (default
  `/projects,/documents,/workspace`).
- It skips `.env`, key and credential files, binaries and build output.
- It only fetches public http(s) URLs. Loopback and private addresses are
  refused.

### Memory service

The `memory` container in `docker/compose.yml` runs the team memory as its
own service. It uses the same image, but runs only
`scripts/memory-service.mjs`. Use it to add data from outside the bots:
yourself, a script, a cron job or another app. What you add goes into the
same Qdrant collection and the same note format as everything else. Every
bot and agent finds it in the `memory_search` it runs at the start of each
task, and `/memoria buscar` finds it in Telegram. You don't need to restart
or re-register anything.

- **Address:** `http://127.0.0.1:8765`, published on loopback only.
  Set `MEMORY_BIND_ADDRESS` and `MEMORY_API_PORT` to change it.
- **Token:** every route except `/health` needs
  `Authorization: Bearer $MEMORY_API_TOKEN`. Set the token in `docker/.env`.
  Without one, the service generates a token into
  `/data/memory-api-token`, inside the `memory-data` volume.
- **Secrets:** the container gets only the memory settings, not the LLM or
  Telegram secrets in `.env`. It mounts `/projects` and `/documents`
  read-only, so notes get the same workspaces as in the agent container.
- **Restarts:** `docker compose up -d memory` starts it on its own, and
  restarting it never touches the agents.

#### Inbox folder

The service watches `MEMORY_INBOX_DIR` on the host. The default is
`docker/memory-inbox`. Within 20 seconds of a change:

- A new file is stored.
- An edited file replaces its old chunks.
- A deleted file is forgotten.

Where a file sits decides where it belongs:

| Where                                                                                           | Belongs to                           |
| ----------------------------------------------------------------------------------------------- | ------------------------------------ |
| At the top, or in `_global/`                                                                    | Global: every workspace sees it.     |
| In a folder named like a repository or folder under `/projects` or `/documents` (`dracma-web/`) | That workspace.                      |
| In any other folder (`ventas/`)                                                                 | Global, tagged with the folder name. |

The same file types as `memory_ingest` are read: md, txt, csv, json, html,
code and so on. Secrets (`.env`, keys) and binaries are skipped, so PDFs
and images are skipped too.

#### API

| Route                | Body or query                                        | Does                                                                                                               |
| -------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `POST /v1/search`    | `{query, workspace?, path?, scope?, level?, limit?}` | Hybrid search, the same one the agents use. It returns `hits` with their text, source and type.                    |
| `POST /v1/notes`     | `{text, title?, source?, tags?, workspace?, scope?}` | Stores free text. Sending the same `source` again replaces the note.                                               |
| `POST /v1/files`     | raw body; `?name=x.md&workspace=app`                 | Saves the file into the inbox and ingests it right away (`ingested: true`). Delete it from the inbox to forget it. |
| `POST /v1/ingest`    | `{source, workspace?, tags?}`                        | Ingests a public URL, or a file or folder under `/projects` or `/documents`.                                       |
| `POST /v1/lessons`   | `{lesson, evidence?, workspace?, scope?}`            | Stores a lesson the agents will follow.                                                                            |
| `GET /v1/sources`    | `?workspace=&type=&limit=`                           | Lists what is stored, one row per file, URL or note, newest first.                                                 |
| `DELETE /v1/sources` | `?source=`                                           | Forgets a source. For an inbox file, delete the file from the inbox instead.                                       |
| `GET /v1/status`     | `?workspace=`                                        | Counts the notes per type.                                                                                         |
| `GET /health`        | none                                                 | Health check. No token needed.                                                                                     |

`workspace` is a repository name (`dracma-web`) or an absolute folder.
Without one, the data is global.

```bash
T=$(grep ^MEMORY_API_TOKEN= docker/.env | cut -d= -f2)
curl -s localhost:8765/v1/notes -H "Authorization: Bearer $T" \
  -d '{"text":"Releases go out on Fridays after QA signs off.","tags":["ops"]}'
curl -s "localhost:8765/v1/files?name=precios.csv&workspace=dracma-web" \
  -H "Authorization: Bearer $T" --data-binary @precios.csv
curl -s localhost:8765/v1/search -H "Authorization: Bearer $T" \
  -d '{"query":"when do releases go out?","workspace":"dracma-web"}'
```

### Data ingestion

- **Project docs, continuously.** The watcher keeps these files of every
  repository in memory, and re-ingests a file when it changes:
  - README, AGENTS.md, CLAUDE.md, CONTRIBUTING, ARCHITECTURE and CHANGELOG
  - `docs/`, `wiki/` and `adr/`
  - the graphify report

  These notes have `type: project-doc`. Turn it off with
  `MEMORY_INGEST_DOCS=false`.

- **Telegram:**
  - `/ingest <path | folder | URL>` ingests the source. For a repository it
    also refreshes the code graph.
  - A file sent to the chat (md, txt, csv, json, code, html; up to 20 MB) is
    saved and ingested. If it has a caption, the caption goes to
    @coordinador.
  - `/memoria` shows what this topic's memory holds.
    `/memoria buscar [tema|carpeta|workspace|todo] <q>` searches it, and
    `/memoria aprende <lesson>` adds a lesson to it.
  - Everything sent in a chat or topic is stored with that topic and its
    working folder.
- **Lessons from the feedback loop.** These are saved automatically as
  `type: lesson`, in the topic and workspace where they happened, so later
  agents there recall them with `memory_search`:
  - 👎 notes
  - fixes the judge suggests for failed evals
  - every applied mechanism

### Self-improvement

`/mejora auto on` is the default. After an eval run with failures, @curador
starts on its own, at most once a day. Proposed guardrail rules and eval cases
that pass validation are applied right away and announced in the chat; undo
one with `/mejora quitar`. New skills always wait for a human ✅.
`/mejora auto off` makes every proposal wait for approval. See
[FEEDBACK-LOOP.md](FEEDBACK-LOOP.md).

## Code graph: Graphify

[Graphify](https://github.com/Graphify-Labs/graphify) is installed in the image,
with its `/graphify` skill. In a conversation, ask the agent to run
`/graphify .` in the project. Graphify writes `graphify-out/` into the project:
`GRAPH_REPORT.md`, `graph.json`, and an interactive `graph.html`. Agents then use
the report and `graphify path` / `graphify explain` to navigate the code.

### Re-indexing on every commit

The watcher scans the projects folder every 5 minutes (three levels deep) for
git repositories and runs `graphify hook install` once in each. The hook
appends to any existing git hooks. After that, every commit, merge, checkout,
or rebase re-indexes the code graph in the background. This covers code only
and needs no LLM. A repository without a graph also gets its first graph built
right away. Turn it off with `GRAPHIFY_AUTO_HOOKS=false`. To remove it from one
repository, run `graphify hook uninstall` there.

Add more folders with `GRAPHIFY_PROJECTS_DIR`, comma-separated. Each one can be
a repository itself or a folder of repositories, for example
`/projects,/documents/my-app`.

Your repositories stay clean in `git status`. Graphify's merge-driver line
goes to `.git/info/attributes`, not `.gitattributes`, and `graphify-out/` goes
to `.git/info/exclude`. Both files are local to that clone and are never
committed. The git hooks themselves live in `.git/hooks`.

Code extraction runs offline. Graphify needs an LLM key only to extract docs,
PDFs and images. Its query log is turned off in the image
(`GRAPHIFY_QUERY_LOG_DISABLE=1`).

## Extra skills

Installed on every start, from `skills/` in this repository:

| Skill                       | Use                                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `senior-devops`             | CI/CD, containers, Kubernetes, IaC, observability, incidents                                                                                       |
| `senior-architect`          | System design, trade-offs, ADRs, migrations                                                                                                        |
| `ux-design`                 | Flows, states, forms, usability, UX writing, accessibility                                                                                         |
| `ui-design`                 | Layout, typography, color, tokens, components, responsive                                                                                          |
| `impeccable`                | Deep design critique and polish (downloads its Linux helper on first use)                                                                          |
| `component-design-patterns` | Component APIs, composition, compound/headless components, state ownership                                                                         |
| `senior-frontend`           | React/Next.js/Vue front ends: architecture, data, performance, accessibility, tests                                                                |
| `senior-backend`            | APIs and services: validation, data and migrations, auth, idempotency, reliability                                                                 |
| `db-architect`              | Schema, keys, indexes, transactions, migrations, replication, partitioning, OLTP/OLAP                                                              |
| `rust-senior`               | Rust ownership/lifetimes, async/Tokio, unsafe/FFI, performance, tests, MSRV                                                                        |
| `change-safety-guard`       | Impact analysis before changes; consent required for deletions, secrets, data, infra; backed-up branches                                           |
| `feature-branch-pr`         | Branch and PR control: feature branches, worktrees for parallel agents, conventional commits, draft PRs                                            |
| `qa-testing`                | Reviews and tests code: unit, integration, API/route handlers, component, E2E, smoke, snapshot, visual regression, performance and Core Web Vitals |
| `ux-ui-storytelling`        | UX/UI design that keeps one narrative across screens, copy and flows                                                                               |
| `docker-containers`         | Dockerize apps, Compose, isolated test containers on a private Docker engine, container deploys (with consent)                                     |
| `cloudflare-wrangler`       | Workers/Pages/OpenNext with wrangler (installed); deploys and secrets need consent                                                                 |
| `latency-optimizer`         | Finds the slowest endpoint/page/job/query, fixes the worst one, PR with before/after numbers (`/latency`, `/bot latency`)                          |
| `code-scans`                | Repo scans by type: performance, database, coverage, dead code, quality, security, dependencies… (`/scan`)                                         |
| `repo-wiki`                 | Generated wiki with Mermaid architecture and source links (`/wiki`)                                                                                |
| `codebase-qa`               | Cited answers about the code and plan mode, read-only (`/ask`, `/plan`)                                                                            |
| `pr-reviewer`               | PR review with Bugs/Flags/Security, tests, verdict, optional auto-fix (`/review`)                                                                  |
| `security-audit`            | OWASP, authz, secrets, dependency and config audit (`/security`)                                                                                   |
| `migration-modernization`   | Framework/language migrations in small tested PRs (`/migrate`)                                                                                     |
| `session-insights`          | Post-mortem of an agent session; lessons saved to memory (`/insights`)                                                                             |
| `pencil-design`             | pen.dev (Pencil) designs through the `pencil` MCP: design → code, code → design, design review (`/design`)                                         |
| `flutter-expert`            | Flutter/Dart apps: architecture, state, tests, performance; checks on the iPhone simulator (`/movil`, [MOBILE.md](MOBILE.md))                      |
| `ios-simulator`             | iPhone/iPad simulators on the Mac through the `simulator` MCP: run, screenshot, logs, taps                                                         |
| `qdrant-memory`             | How to use the shared memory                                                                                                                       |
| `code-review`               | From the OpenHands extensions package                                                                                                              |
| `graphify`                  | Installed by Graphify itself                                                                                                                       |

They go to `~/.agents/skills` (OpenHands agent, also forwarded to ACP agents)
and to Claude Code's own skills directory. Copies managed this way are replaced
on each start, so edit them in `skills/` and rebuild. Skills you add to those
directories yourself are left alone.

## Design agent profiles

Choose these profiles from **Settings → Agent profiles**:

- `design-ux-auditor` reviews real user flows, action placement, accessibility
  and scrolling. It reports prioritized findings with evidence and concrete
  acceptance checks. It makes edits when requested.
- `design-ui-implementer` implements improvements with the project's components
  and design system. It verifies real controls and compares the effort and
  scroll distance for the same task and viewport before and after the change.

## QA, performance and security agent profiles

These profiles are registered automatically at startup with the same LLM as
`default` and can be selected from **Settings → Agent profiles**:

- `qa-engineer` turns acceptance criteria into a risk-based matrix across unit,
  API contract, integration, E2E and live paths. It reproduces failures before
  editing, adds focused regressions, and reports passed, failed, blocked and
  not-run checks separately.
- `performance-optimizer` measures a representative baseline first, profiles
  the largest bottleneck, makes the smallest safe change, then repeats the
  same measurement and reports before/after distributions.
- `security-auditor` maps trust boundaries before testing authentication,
  server-side authorization, tenant isolation, secrets, injection, SSRF,
  command execution, webhooks, idempotency, rate limits and dependency risk.
  It uses synthetic authorized evidence and never prints credentials.

Their instructions require a final `VERIFICACIÓN:` line and a redacted
`memory_learn` update with the validated scenario, root cause or baseline,
remediation and remaining coverage. The built-in eval suite includes
`tenant-authorization`, which uses Python's standard-library `unittest`
runner, so security regressions can be scored without installing another
dependency.

New QA, performance and security profiles use
`AGENT_PROFILES_LLM_PROFILE` when set. Without that override they default to
`deepseek-v4.1-flash-1017`; validate the profile in **Settings → LLM** before a
container rebuild. Existing profiles keep their edited LLM choice.

The durable prompt queue survives server restarts because each conversation's
`user-prompt-queue.json` is kept in the state volume. Canvas retrieves the
pending list from the conversation detail endpoint, which includes the currently
active prompt; only the prompts waiting behind it are displayed. A new turn
does not start until the active turn finishes. After changing the model with
`/switch_profile`, the current model is reflected immediately and the waiting
queue remains attached to the same conversation.

## Git and pull requests

`feature-branch-pr` makes agents work on `feat/…` branches and open pull
requests instead of committing to the default branch. Agents in a Telegram
`/team` each use their own git worktree and branch. The lead then integrates
them on one feature branch and opens a single PR. Nothing is merged into the
default branch.

To let agents push and open PRs, set these in `.env`: `GIT_USER_NAME`,
`GIT_USER_EMAIL`, and `GH_TOKEN`. For the token, use a fine-grained GitHub
token with Contents and Pull requests read/write. Instead of the token, you can
sign in once:

```bash
docker exec -it agent-canvas gh auth login
```

The login is kept in the state volume, and `gh` serves as git's credential
helper.

## Change safety guard

The `change-safety-guard` skill and the `safe-branch` tool keep agents from
damaging or deleting anything without your consent:

- Before working, the agent lists what it will add, modify, and **delete or
  replace**, plus any risky areas. Deletions and risky changes need your yes.
- `safe-branch start <slug> [--worktree]` refuses to run over uncommitted
  changes, tags the current commit as a local backup (`safety/<time>-<branch>`),
  and creates `feat/<slug>` from the up-to-date default branch. It never
  deletes, resets, stashes, or pushes.
- `safe-branch check` compares the work with the base branch and flags deleted
  files, secrets files and secret-looking values, database migrations and
  schema changes, renames, bulk removals, CI/deploy config, and dependency
  changes. Exit code 2 means the agent must stop and ask before committing or
  pushing.
- `safe-branch backups` lists the backup tags. To get a state back:
  `git switch -c restore <tag>`.
- `safe-branch branches` shows every local branch and worktree, with:
  - how far it is ahead of and behind the base
  - whether it is merged or pushed
  - any uncommitted work
- `safe-branch split` suggests how to split a large change into focused
  commits, one per area.
- `safe-branch commits` lints the branch's commits. It flags messages that
  aren't Conventional Commits, `fixup!` and WIP commits, oversized commits,
  and commits that mix more than 3 areas.
- `safe-branch sync [--upstream <url>] [--apply]` keeps a fork current
  without touching our changes. It fetches upstream, deepening a shallow
  clone if needed. It lists the new commits and the files each side
  changed, and runs a trial merge.

  With `--apply` it takes a backup tag, merges upstream on
  `sync/<remote>-<date>`, and checks that every file only we changed is
  unchanged. On conflicts it stops on that branch. It never touches our
  main branch, rebases or pushes.

  The `upstream` Telegram bot (`/bot upstream`) runs this weekly and
  reports. Merging into main waits for your OK.

This is guidance plus a tool, not a sandbox: agents can still run shell
commands. For hard limits, keep `AUTO_LOGIN` off on shared machines, mount
only the folders agents need (`DOCUMENTS_DIR`), and turn on confirmation for
risky actions in Canvas.

## Cloudflare

`wrangler` is installed in the image. To let agents use your account, set
`CLOUDFLARE_API_TOKEN` (scoped to what they need) and `CLOUDFLARE_ACCOUNT_ID`
in `.env`. The `cloudflare-wrangler` skill keeps work local or on preview
versions, and requires your consent for deploys, secrets, and remote data.

Projects mounted from macOS (under `/documents` or `/projects`) have macOS
native binaries in `node_modules` (workerd, esbuild), which don't run in the
Linux container. Agents work in a git worktree with its own `npm ci` instead
of reinstalling in your checkout.

Cloudflare's remote MCP servers (bindings, browser rendering, …) authenticate
with OAuth, and their tokens expire. If they show "failed to start", remove
them in Canvas → Settings → MCP and add them again, or rely on `wrangler` with
an API token.

## Private Docker engine

With `COMPOSE_PROFILES=docker` and `AGENT_DOCKER_HOST=tcp://docker:2375` in
`.env`, compose runs a Docker-in-Docker service (`agent-canvas-docker`). Agents
use it to build images and run throwaway containers for tests. It is isolated
from the host: agents can't see or stop your other containers. Ports of
containers started there are reached at `docker:<port>`. `/projects` and
`/documents` are mounted at the same paths, so bind mounts work.

It runs privileged and isn't published on the host. Leave the profile off on
servers where agents shouldn't run containers. Free space with
`docker exec agent-canvas-docker docker system prune -af`.


## Memory maintenance and graph-first navigation

At startup the watcher now:

- creates Qdrant payload indexes for `metadata.type`, `workspace`, `folder`,
  `scope`, `source`, `turn_id` and `conversation_id`, so filtered recall stays
  fast as the collection grows;
- removes duplicate conversation summaries. The note key is
  `(conversation_id, turn_id)`; old notes without a turn id are deduplicated
  only when their exact document is repeated, so distinct turns are never
  merged;
- retries transient Qdrant 5xx/timeouts three times with a short backoff.

Run maintenance manually:

```bash
node scripts/memory-dedupe.mjs --dry-run
node scripts/memory-dedupe.mjs
```

The `knowledge` MCP server exposes graph-first tools. For a structural question,
call `graph_query` with a small token budget before a broad grep/read loop;
`graph_report` gives the architecture map, `graph_explain` a symbol,
`graph_path` A→B, `graph_affected` the reverse impact of a change, and
`graph_update` refreshes a stale graph. This keeps code knowledge out of the
prompt until it is relevant.

### Auto-compaction

The default profile compacts at 160 events or 80,000 tokens, keeps the first 3
turns, and requires 20% progress before counting a summary as successful. The
task board and handoff note are the durable working memory after a compaction;
`memory_search` and `memory_learn` are the durable team memory across agents.


### Automatic graph context on every turn

`memory-recall-hook.mjs` now does two things before a user prompt reaches the
model:

1. retrieves matching workspace memory (when auto-recall is on);
2. when the workspace has `graphify-out/graph.json`, runs a bounded
   `graphify query` for the user's request and injects a short structural
   context block (default ~500 tokens, depth 2).

If the workspace has no graph, the hook starts `graphify update` detached and
asks the agent to use `graph_report` on the next turn; it never blocks the
first turn on a large build. Set `GRAPHIFY_AUTO_CONTEXT=false` to disable the
automatic context, or tune `GRAPHIFY_QUERY_BUDGET` and
`GRAPHIFY_QUERY_TIMEOUT_MS`. The hook timeout is 5 seconds.
