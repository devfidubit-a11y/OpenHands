# Agent Canvas docs

This directory contains the project documentation.

- [Architecture](./architecture.md): system boundaries, runtime modes, and quality gates.
- [Using ACP agents](./ACP_AGENTS.md): onboard and configure external agents (Claude Code, Codex, Gemini CLI, Pi, OpenCode).
- [Coordinate agents from Telegram](./TELEGRAM.md): run several agents from a Telegram chat, and use Claude with an API key or a Pro/Max subscription.
- [Deploy on another server](./DEPLOY.md): package the all-in-one Docker image into a bundle and run it with Docker Compose.
- [Shared memory, code graph, and skills](./MEMORY.md): Qdrant memory (hybrid search, and the separate memory service with its API and inbox folder), Graphify, and the extra skills in the Docker image.
- [Flutter agents, the iPhone simulator and the Android emulator](./MOBILE.md): the `flutter` and `mobile-qa` profiles, and the `simulator` MCP on the Mac.
- [Up-to-date docs for every stack](./STACK_DOCS.md): the Context7 MCP and the daemon that tracks new releases.
- [Development guide](./DEVELOPMENT.md)
- [Canvas Extensions manual testing](./CANVAS_EXTENSIONS_TESTING.md)
- [Self-hosting guide](./SELF_HOSTING.md)
- [Let an agent use your DigitalOcean backend](./DIGITALOCEAN_AGENTS.md): the session key, the five bridge calls, and the SDK.
- [Integrating DefenseClaw](./DefenseClaw.md): run the DefenseClaw security governance layer alongside the Agent Server.
- [Testing matrix](./TESTING_MATRIX.md): release smoke-test coverage across installers, operating systems, and agents.
- [Feature verification map](../.agents/skills/verify-openhands/references/feature-map/README.md): every user-facing feature with entry points and rerunnable `control-openhands` recipes; start with the [verify-openhands skill](../.agents/skills/verify-openhands/SKILL.md) to launch and drive the real app.
