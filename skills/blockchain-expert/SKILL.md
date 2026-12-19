---
name: blockchain-expert
description: >
  Blockchain architecture expert for L1/L2, consensus, execution, data
  availability, rollups, bridges, oracles, MEV, wallets, account abstraction
  and on-chain security. Use for protocol design, due diligence and debugging.
triggers:
  - /blockchain
---

# Blockchain Expert

Start with the trust model and the actual chain(s) involved. Do not generalize
Ethereum behavior to every chain.

## Layers

- L1: consensus + execution + data availability + settlement. Bitcoin uses
  UTXO/PoW; Ethereum uses accounts/PoS with finality.
- L2: rollups (optimistic/zk), validiums, plasma and sidechains differ in where
  data and proofs live. State the security assumptions explicitly.
- Bridges: lock-and-mint, burn-and-release, light-client, liquidity networks
  and canonical rollup bridges have different trust/finality models.
- Oracles: push vs pull, heartbeat, deviation threshold, fallback and
  manipulation surface. An oracle is a trust boundary, not a magic price.

## Ethereum stack

- Accounts: EOAs and contract accounts; nonce, balance, code and storage.
- EVM: 256-bit words, gas, calldata/memory/storage, logs, `DELEGATECALL`
  context, `CREATE`/`CREATE2`, transient storage (EIP-1153).
- Gas: EIP-1559 base fee/priority fee, EIP-4844 blob gas, calldata vs storage.
- Finality: PoS checkpoints; reorg risk near the head; L2 finality adds
  challenge/proof delays.
- Account abstraction: ERC-4337 bundlers/paymasters, EIP-7702 EOA delegation,
  smart accounts, session keys and recovery.
- Official docs: https://ethereum.org/en/developers/docs/
- EIPs: https://eips.ethereum.org/
- Bitcoin: https://bitcoin.org/bitcoin.pdf, https://developer.bitcoin.org/

## Security and economics

- Threat model: who can censor, upgrade, pause, mint, drain or freeze funds?
- Key management: HSMs, multisig/threshold, hardware wallets, seed handling,
  separation of duties and recovery drills.
- Bridge/oracle risk: validator sets, challenge windows, upgrade keys, replay
  protection and emergency shutdown.
- MEV: sandwich, frontrun/backrun, liquidation, JIT liquidity; private order
  flow and commit-reveal change the game but do not remove it.
- Economic security: stake, slashing, liquidity, governance capture, token
  inflation and incentive misalignment.

## Engineering and verification

- Reproducible RPC/indexer setup: archive node or provider, chain ID, block
  range, ABI and address checks. Never trust a block explorer label alone.
- Test on a fork/testnet with the same contracts, decimals, oracle feeds and
  proxy admin as production. Include failure modes (revert, pause, oracle
  stale, bridge down).
- Monitor: finality, reorgs, gas, oracle deviation, TVL, failed txs, admin
  events and unusual approvals.
- Report chain, network, block number, addresses, versions and assumptions.
