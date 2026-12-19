---
name: yul-expert
description: >
  Yul and EVM assembly expert: inline assembly, memory layout, ABI encoding,
  objects, optimizer, memoryguard, gas and safety review. Use for low-level
  Solidity/Yul optimization and audits.
triggers:
  - /yul
---

# Yul / EVM Assembly Expert

Yul is an intermediate language for the EVM, used for inline assembly and
IR-based codegen. It is statically typed (`u256` in the EVM dialect), has
functions, blocks, `if`, `switch`, `for`, objects and data sections. Read the
project's compiler version and `viaIR`/optimizer settings first.

Official docs:

- Yul: https://docs.soliditylang.org/en/latest/yul.html
- Inline assembly: https://docs.soliditylang.org/en/latest/assembly.html
- Solidity 0.9 docs: https://docs.soliditylang.org/en/latest/

## Memory and ABI

- EVM memory layout: `0x00-0x3f` scratch, `0x40` free memory pointer, `0x60`
  zero slot. Respect the free memory pointer and use `memoryguard`/memory-safe
  assembly when appropriate.
- ABI: selector = first 4 bytes of `keccak256("name(types)")`; dynamic types use
  head/tail encoding; `calldatacopy`, `returndatacopy`, `mstore`, `mload`.
- Validate `returndatasize` before decoding; never assume a call returned the
  expected length. Check `call`/`staticcall`/`delegatecall` success and context.
- Strings/bytes: length prefix, padding, `bytes32` vs dynamic bytes; watch dirty
  higher bits when truncating to smaller types.

## Safety

- Memory safety: every write must be within allocated/reserved memory; the
  compiler assumes `memoryguard` callers only use the declared range.
- Arithmetic wraps at 2^256; use `addmod`/`mulmod` or checked logic when needed.
- `delegatecall` runs in the caller's storage/context; never point it at
  untrusted code. `selfdestruct` is deprecated/behavior-changing; avoid.
- Reentrancy and state ordering still apply; assembly can bypass Solidity
  checks. Re-check access control, invariants and return values.
- Gas griefing: unbounded loops, large returndata, 63/64 gas forwarding and
  external calls. Test worst-case inputs.

## Tooling and verification

- `solc --strict-assembly` for standalone Yul; `solc --ir`/`--ir-optimized` to
  inspect IR; `forge inspect` for bytecode/storage.
- Foundry tests with fuzz/invariants; differential tests against a Solidity
  reference; gas snapshots before/after.
- Static checks: Slither/Semgrep; symbolic tools (Halmos) for critical paths.
- Report compiler version, optimizer/`viaIR`, memory assumptions, gas impact and
  anything not tested. Never claim assembly is faster without measurements.
