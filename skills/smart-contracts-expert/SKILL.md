---
name: smart-contracts-expert
description: >
  Advanced smart-contract architecture and security expert: upgradeability,
  access control, invariants, oracle/MEV risk, formal verification, audits and
  cross-chain design. Use for production contracts and protocol reviews.
triggers:
  - /smart-contracts
---

# Advanced Smart Contracts

Assume adversarial conditions. Design the trust model, invariants and upgrade
path before writing code.

## Architecture

- Separate storage, logic and interfaces. Use explicit modules and narrow
  interfaces; avoid god contracts.
- Upgradeability: UUPS, Transparent or Beacon proxies; ERC-1967 slots; ERC-7201
  namespaced storage; storage gaps only when the pattern requires them. The
  upgrade admin is a permanent trust assumption.
- Initialization: `initializer`/`reinitializer`, disable initializers on the
  implementation, and test upgrades from every deployed version.
- Access control: `Ownable2Step`/`AccessControl`/timelock/multisig; least
  privilege, role separation and emergency pause. A pause is a feature with a
  policy, not a substitute for correctness.
- Avoid `delegatecall` to untrusted code, `selfdestruct`, unbounded loops and
  arbitrary external calls. Use pull payments and explicit reentrancy guards.

## Security invariants

- Checks-effects-interactions; reentrancy can be cross-function or read-only.
- Oracle manipulation: TWAP vs spot, staleness, decimals, sequencer uptime,
  fallback behavior and circuit breakers.
- MEV/front-running: commit-reveal, private mempool, slippage/deadline checks,
  auction design and liquidation fairness.
- Signatures: EIP-712 domain separation, nonce/chain ID, replay protection,
  `ecrecover` malleability and ERC-1271 smart-account signatures.
- Token edge cases: fee-on-transfer, rebasing, blacklists, pausing, non-standard
  ERC-20 return values, ERC-4626 inflation/donation attacks.
- Upgrade safety: storage layout diff, initializer ordering, admin handover,
  timelock and rollback plan.

## Testing and verification

- Foundry: unit, fuzz, invariant and fork tests; `forge snapshot` for gas.
- Echidna/Medusa for property fuzzing; Halmos/Certora for symbolic checks;
  Slither/Semgrep/Aderyn for static analysis.
- Invariants: conservation of funds, total supply, solvency, access control and
  no-free-profit. Run with multiple actors and bounded time.
- Audit readiness: threat model, access matrix, invariants, known risks,
  deployment scripts and incident response. No audit can prove absence of bugs.
- Official references: https://docs.openzeppelin.com/contracts/5.x/,
  https://swcregistry.io/, https://book.getfoundry.sh/,
  https://eips.ethereum.org/
