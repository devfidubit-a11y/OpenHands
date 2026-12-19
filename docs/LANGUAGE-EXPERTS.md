# Language and domain experts

Eleven expert agent profiles are available in Agent Canvas on the local and
server deployments. All use `deepseek-v4.1-flash-1214`. Each has a matching
skill with advanced references, a version policy and a verification checklist.

| Profile                  | Skill                    | Default LLM                | Focus                                                              |
| ------------------------ | ------------------------ | -------------------------- | ------------------------------------------------------------------ |
| `cpp-expert`             | `cpp-expert`             | `deepseek-v4.1-flash-1214` | C++20/23/26, CMake, concurrency, performance, ABI, sanitizers      |
| `game-dev-expert`        | `game-dev-expert`        | `deepseek-v4.1-flash-1214` | Game loops, ECS/FSM, physics, input, saves, networking, game feel  |
| `unity-expert`           | `unity-expert`           | `deepseek-v4.1-flash-1214` | Unity 6.7 LTS, C#, URP/HDRP, Addressables, Input System, profiling |
| `poker-holdem-expert`    | `poker-holdem-expert`    | `deepseek-v4.1-flash-1214` | Texas Hold'em rules, equity, ranges, ICM, tournament/cash analysis |
| `blockchain-expert`      | `blockchain-expert`      | `deepseek-v4.1-flash-1214` | L1/L2, consensus, rollups, bridges, oracles, MEV, wallets          |
| `smart-contracts-expert` | `smart-contracts-expert` | `deepseek-v4.1-flash-1214` | Upgradeability, access control, invariants, audits, cross-chain    |
| `solidity-expert`        | `solidity-expert`        | `deepseek-v4.1-flash-1214` | Solidity 0.9, storage/gas, ABI, security, Foundry/Hardhat          |
| `yul-expert`             | `yul-expert`             | `deepseek-v4.1-flash-1214` | Yul/EVM assembly, memory, ABI encoding, optimizer, memoryguard     |
| `db-architect`           | `db-architect`           | `deepseek-v4.1-flash-1214` | Schema, keys, indexes, transactions, migrations, scaling, Postgres |
| `rust-senior`            | `rust-senior`            | `deepseek-v4.1-flash-1214` | Ownership, lifetimes, async/Tokio, unsafe/FFI, performance, tests   |
| `devops-senior`          | `senior-devops`          | `deepseek-v4.1-flash-1214` | CI/CD, containers, IaC, observability, rollout, incidents          |

Backend architecture is covered by `senior-backend` + `senior-architect`;
frontend by `senior-frontend`, `openhands-ui-design`, `impeccable`,
`refactoring-ui`, `web-typography` and `qa-testing`. The `backend-senior` and
`frontend-senior` subagents and the `minimax-m4-backend-senior` /
`minimax-m4-frontend-senior` profiles (now on 1214) provide execution lanes.

## Current language versions

- **C++**: C++23 is the published standard (ISO/IEC 14882:2024); C++26 is in
  progress. Verify the compiler's `__cplusplus` and `__cpp_*` support.
- **Unity**: Unity 6.7 LTS (`6000.7.0f1` at the time of this note) is the
  current LTS line; Unity 7 is beta. Check `ProjectSettings/ProjectVersion.txt`.
- **Solidity**: 0.9.0 was released on 2026-12-08. Key breaking changes: ABI
  coder v1 removed, virtual/override modifiers removed, internal function
  pointer comparisons removed, old EVM versions dropped.
- **Yul**: the EVM dialect shipped with Solidity; use the compiler version's
  Yul and inline-assembly docs.
- **C# / .NET**, Flutter/Dart, Node, Next.js, NestJS, Python, Rust, Go, Java:
  see the always-on `stack-versions` note and the `STACK_DOCS.md` watcher.

## How the experts get current documentation

1. **Skills**: `skills/<expert>/SKILL.md` contains the distilled, version-aware
   playbook and official links. The skill is loaded into every agent image.
2. **Context7 MCP**: the agent resolves the library and reads version-specific
   docs at runtime. This is preferred over relying on model memory.
3. **Stack docs watcher**: `scripts/stack-docs-watcher.mjs` now also tracks
   Solidity, Yul and Unity, alongside C++, C#/.NET, Flutter, Node, Python, Rust,
   Go, Java and JavaScript/TypeScript. It stores release notes in Qdrant memory
   as `stack-docs` and rewrites the always-on `stack-versions` note.
4. **Qdrant**: `memory_search` with `include_stack_docs: true` retrieves the
   stored release docs when the task is about a specific framework/version.
5. **Expert docs**: the skill files and this note can be ingested into
   `/documents/Expertos` so auto-recall and `memory_search` surface them in
   project conversations.

## How to use

- Select the profile in **Agents** or start a conversation with it.
- Ask the agent to load its skill by name, for example: “Use the
  `solidity-expert` skill and review this contract.”
- The expert profile already instructs the agent to load the skill first and
  to report versions, commands, tests and anything not verified.

## Maintenance

- Re-run `register-agent-profiles.mjs` (or restart the container) to create
  missing profiles. Existing profiles are not overwritten.
- When a language has a new breaking release, update the matching skill and the
  version table here; then rebuild the image and deploy.
- Keep the expert prompts and skills aligned: the prompt routes, the skill
  carries the deep detail.
