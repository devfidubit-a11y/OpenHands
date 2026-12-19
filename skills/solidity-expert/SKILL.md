---
name: solidity-expert
description: >
  Solidity 0.9 expert for language semantics, storage/gas, ABI, inheritance,
  security patterns, Foundry/Hardhat testing and compiler configuration. Use
  for contract implementation, review and upgrades.
triggers:
  - /solidity
---

# Solidity Expert

Check the compiler version and EVM target before writing code. Solidity 0.9.0
was released on 2026-12-08; 0.9.x is the current line. Read the exact pragma,
optimizer and `evmVersion` in the project.

## Solidity 0.9 breaking changes

- ABI coder v1 and `pragma abicoder v1` are removed; v2 is the only coder.
- `pragma experimental SMTChecker` is rejected; use the `chc` model checker.
- Modifiers cannot be `virtual`/`override`; every modifier has a body and name
  conflicts across bases are rejected.
- Internal function pointers cannot be compared with `==`/`!=`.
- EVM versions `homestead`, `tangerineWhistle`, `spuriousDragon` and `byzantium`
  are no longer supported.
- Full list: https://docs.soliditylang.org/en/latest/090-breaking-changes.html
- Docs: https://docs.soliditylang.org/en/latest/

## Language and layout

- Data locations: storage, memory, calldata; know when copies happen. Use
  `calldata` for external read-only parameters.
- Inheritance: C3 linearization; explicit `override`/`super`; avoid deep trees.
  Prefer composition and libraries for shared logic.
- Custom errors, events, `receive`/`fallback`, `try/catch`, `unchecked`,
  `immutable`/`constant`, transient storage and user-defined value types.
- ABI: selectors, dynamic types, `abi.encode`/`decode`, `bytes.concat`,
  `string.concat`; check return-data size and low-level call success.
- Storage: slot packing, SSTORE cost, cold/warm access, mappings vs arrays,
  delete refunds/costs, and storage layout stability for upgrades.

## Gas and compiler

- Measure with `forge snapshot`/`--gas-report`; do not hand-wave gas.
- Optimizer runs trade deployment size for runtime gas. `viaIR` can help complex
  code but changes stack behavior; test it.
- Prefer custom errors to revert strings, events for off-chain data, calldata
  over memory, and `unchecked` only with proven bounds.
- Use assembly only when measured and reviewed; see the `yul-expert` skill.

## Security and testing

- Reentrancy, access control, oracle manipulation, signature replay, frontrun,
  DoS, delegatecall, upgrade storage collisions and token edge cases.
- Foundry: unit, fuzz, invariant, fork and gas tests; Hardhat for integration.
- Static analysis: Slither, Aderyn, Semgrep; formal tools where justified.
- Verify bytecode, constructor args, proxy admin and storage layout before
  deployment. Report compiler version, optimizer, EVM target and checks not run.
