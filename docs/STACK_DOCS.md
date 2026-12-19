# Up-to-date docs for every stack

Models are trained on docs that age. Two pieces keep the agents current
without anyone doing anything:

1. **Source: Context7.** The `context7` MCP gives every agent current,
   version-specific docs and code examples for libraries and frameworks:
   Flutter, Dart packages, Node, Next.js, NestJS, React, Python, Rust, Go,
   .NET, Java, Unity, Solidity/Yul, and thousands more. The agent calls `resolve-library-id`,
   then asks the docs for that library and topic.
   - It is registered on startup and points to
     `https://mcp.context7.com/mcp`.
   - It works without a key. With `CONTEXT7_API_KEY` in `docker/.env`, the
     rate limits are higher. `CONTEXT7_MCP=false` turns it off.
2. **Daemon: the stack docs watcher** (`scripts/stack-docs-watcher.mjs`). It
   runs at container startup and every hour by default. It reads release
   histories as well as the latest stable versions. On the first run it
   records a baseline and collects the current release. Subsequent checks
   collect each newly listed stable release, including patches on an older
   tracked line and releases published while the container was offline.
   - Saves release notes by version and indexes them in shared memory as
     `stack-docs`, with both the stack and `<stack>@<version>` tags. When a
     publisher offers a live `llms.txt` index, it captures the index with
     the current release.
   - Persists the release queue before downloading. A failed download or
     indexing attempt is retried and does not prevent other releases from
     syncing. Previous release notes remain searchable.
   - rewrites the always-on `stack-versions` note. Every agent sees it,
     whether it was started from OpenHands, Claude Code or Telegram. The
     note has the version table and the rule: read the version the project
     uses, then follow the docs for that version through Context7, not
     memory.

| Stack                   | Release history                                    | Notes                                                                                           |
| ----------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Flutter                 | Flutter stable SDK archive                         | Tagged Flutter releases and docs index                                                          |
| Dart                    | Dart stable SDK archive                            | Tagged SDK changelog and docs index                                                             |
| Node.js                 | `nodejs.org/dist/index.json`                       | Version-specific release posts                                                                  |
| Next.js / NestJS        | npm package history                                | Tagged releases and docs index                                                                  |
| Python                  | `python.org/downloads/`                            | Version-specific Python release pages                                                           |
| Rust                    | Stable `RELEASES.md`                               | Changelog at each Rust tag                                                                      |
| Go                      | `go.dev/doc/devel/release`                         | Individual release entries                                                                      |
| C# / .NET               | .NET release metadata                              | Release notes for active and maintenance channels                                               |
| C++                     | LLVM/Clang Atom feed and paginated release history | Tagged LLVM/Clang compiler releases. See the engineering catalog for the ISO language standard. |
| Solidity                | GitHub releases (`argotorg/solidity`)              | Tagged Solidity releases, docs and 0.9 breaking changes                                         |
| Yul / EVM assembly      | Solidity release stream                            | Yul dialect docs and inline-assembly reference shipped with Solidity                            |
| Unity                   | Unity Editor release API (LTS stream)              | Unity LTS version, release notes and versioned manual                                           |
| JavaScript / TypeScript | npm TypeScript package history                     | Tagged TypeScript releases. The current note also reports the ECMAScript edition.               |
| Java                    | Adoptium GA history                                | Temurin releases for the current feature and LTS lines listed by Adoptium                       |

If a feed fails, the last known version stays. Recovery can cover only releases
still listed by the publisher. Architecture and UX/UI references are consulted
directly from their publisher through the engineering catalog.

## Use it

- **Agents** do it on their own because of the always-on note. To search
  the stored release notes, call `memory_search` with level `todo`, for
  example: "flutter 3.50 release notes".
- **Telegram**: `/versiones` shows the current versions and the recent
  changes.
- **OpenHands**: `/engineering-docs` opens the workflow and [source catalog](../skills/engineering-docs/references/sources.md).
  It covers the project version, official references, software architecture
  and patterns, components, senior frontend, DevOps, and responsive,
  accessible UX/UI. Language and topic keywords also surface the workflow
  automatically in new conversations.
- **Ponytail**: `/ponytail` applies the upstream coding skill for a small,
  complete change. The [bundled skill](../skills/ponytail/SKILL.md) comes from
  [Ponytail revision `ebd8654`](https://github.com/dietrichgebert/ponytail/blob/ebd8654c2c627f721eb8f9c0d1bd4090a29f9e10/skills/ponytail/SKILL.md),
  with an OpenHands command trigger added. The bundle contains the skill and its MIT license.

## Settings (`docker/.env`)

| Variable                | Default |                                                                                                            |
| ----------------------- | ------- | ---------------------------------------------------------------------------------------------------------- |
| `STACK_DOCS_WATCH`      | `true`  | `false` turns the daemon off                                                                               |
| `STACK_DOCS_INTERVAL_H` | `1`     | Hours between checks (minimum 1)                                                                           |
| `STACK_DOCS_STACKS`     | all     | Comma list: `flutter,dart,node,nextjs,nestjs,python,rust,go,csharp,cpp,solidity,yul,unity,javascript,java` |
| `STACK_DOCS_INGEST`     | `true`  | `false` keeps the local release archive and skips Qdrant indexing                                          |
| `STACK_DOCS_ALWAYS_ON`  | `true`  | `false` skips the always-on note                                                                           |

The persistent state directory contains `stack-docs-state.json` (last check,
seen releases and pending work) and `stack-docs-releases/<stack>/<version>.json`
(release documents and their sources).

The daemon never upgrades your toolchains or your projects' dependencies.
Agents suggest an upgrade as a separate change.
