# Engineering source catalog

Use the exact project or deployment version when a source offers a version
selector. Use current stable pages to answer questions about what is latest.

## Languages and Flutter

| Topic | Primary documentation |
| --- | --- |
| Flutter | [Guides](https://docs.flutter.dev/), [API reference](https://api.flutter.dev/), [SDK archive](https://docs.flutter.dev/install/archive), [app architecture](https://docs.flutter.dev/app-architecture), [adaptive and responsive UI](https://docs.flutter.dev/ui/adaptive-responsive) |
| Dart | [Language guides](https://dart.dev/language), [Effective Dart](https://dart.dev/effective-dart), [SDK API](https://api.dart.dev/), [what's new](https://dart.dev/resources/whats-new) |
| Go | [Language specification](https://go.dev/ref/spec), [standard library](https://pkg.go.dev/std), [release notes](https://go.dev/doc/devel/release), [module reference](https://go.dev/ref/mod) |
| Python | [Version-selectable language and standard library docs](https://docs.python.org/3/), [PEPs](https://peps.python.org/), [Python Packaging User Guide](https://packaging.python.org/) |
| Rust | [Stable toolchain docs](https://doc.rust-lang.org/stable/), [language reference](https://doc.rust-lang.org/reference/), [Cargo book](https://doc.rust-lang.org/cargo/), [edition guide](https://doc.rust-lang.org/edition-guide/) |
| C++ | [ISO C++ Working Group](https://www.open-std.org/jtc1/sc22/wg21/), [C++ Core Guidelines](https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines), [Clang language support from the LLVM source](https://raw.githubusercontent.com/llvm/llvm-project/main/clang/www/cxx_status.html), [GCC language support](https://gcc.gnu.org/projects/cxx-status.html) |

## Patterns, architecture and components

- [Martin Fowler's Patterns of Enterprise Application Architecture catalog](https://martinfowler.com/eaaCatalog/) and [Microsoft's Cloud Design Patterns](https://learn.microsoft.com/en-us/azure/architecture/patterns/). Choose a pattern based on the problem, constraints and operational cost.
- [C4 model](https://c4model.com/), [arc42 template](https://arc42.org/overview/) and [AWS guidance on architectural decision records](https://docs.aws.amazon.com/prescriptive-guidance/latest/architectural-decision-records/). Capture relevant constraints, interfaces, tradeoffs, decision status and consequences.
- [Thinking in React](https://react.dev/learn/thinking-in-react), [React state management](https://react.dev/learn/managing-state), [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/intro.html), [Storybook stories](https://storybook.js.org/docs/writing-stories) and [Testing Library guiding principles](https://testing-library.com/docs/guiding-principles/). For other frameworks, use their maintainers' docs for the installed version.

## DevOps and production

- [Docker](https://docs.docker.com/), [Kubernetes](https://kubernetes.io/docs/), [Terraform](https://developer.hashicorp.com/terraform/docs), [GitHub Actions](https://docs.github.com/en/actions) and [OpenTelemetry](https://opentelemetry.io/docs/).
- [Google SRE books](https://sre.google/books/) and [DORA capabilities](https://dora.dev/capabilities/) for delivery, reliability, observability and incident response.

## UX, UI, and the web platform

- [WCAG](https://www.w3.org/WAI/standards-guidelines/wcag/), [WAI-ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/) and the [HTML Living Standard](https://html.spec.whatwg.org/). Check semantics and keyboard interaction against the relevant pattern.
- [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines), [Android design guidance](https://developer.android.com/design/ui/mobile) and [Material Design 3](https://m3.material.io/). Use the platform and product design system that apply to the task.
- [Responsive design](https://web.dev/learn/design/) and [Web Vitals](https://web.dev/articles/vitals). Validate with realistic widths, input modes and content lengths, and measure performance before and after an optimization.
