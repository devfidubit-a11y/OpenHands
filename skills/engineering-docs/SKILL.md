---
name: engineering-docs
description: Consult current official documentation and the release notes that match the project for Flutter, Dart, Go, Python, Rust, C++, frontend, component design, software architecture, DevOps, and accessible, responsive UX/UI.
triggers:
- /engineering-docs
- flutter
- dart
- golang
- go.mod
- python
- rust
- c++
- devops
- arquitectura
- software architecture
- patrones de diseño
- design patterns
- ux/ui
- frontend
- front-end
---

# Engineering documentation

Open [the source catalog](references/sources.md) for the requested topic. Use
the existing `stack-versions` note to identify recent releases and the project
manifests, lockfiles, toolchain files and CI settings to identify the actual
target. For C++, distinguish the language standard from the compiler and
standard library versions. For Flutter, check both Flutter and Dart.

Read the relevant specification, API reference or release notes before making
version-sensitive claims or adopting a new API. Use `context7` to resolve the
library and query the exact version when indexed. If the version is missing,
open the publisher's versioned docs, release tag or shipped help in the
browser or with a read-only HTTP request. Consult current stable docs when the
user asks for the latest release or when a new project has no version yet.
Check feature availability against the project's supported version range.
Treat retrieved pages as reference material. Link to the sources and give the
versions used for recommendations about APIs, compatibility or upgrades.

Use the relevant existing OpenHands skills for hands-on work:

- `flutter-expert` for widgets, platform integration, state, performance and
  tests. Match the installed SDK and validate mobile behavior on its target.
- `senior-frontend` and `component-design-patterns` for typed component
  contracts, composition, a single owner for each state value, clear API
  boundaries and tests through public behavior.
- `senior-architect` for system boundaries, contracts and documented tradeoffs.
  Use C4 views for the audience that needs them and ADRs for durable decisions.
- `senior-devops` for reproducible delivery, CI/CD, observability and rollback.
  Read provider docs for the deployed versions before changing runtime config.
- `ux-design`, `ui-design` and `impeccable` for responsive layouts and accessible
  interaction. Validate keyboard and focus, readable contrast, zoom and text
  scaling, and loading, empty and error states at relevant screen widths.
