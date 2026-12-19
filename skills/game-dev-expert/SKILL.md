---
name: game-dev-expert
description: >
  Game development expert for gameplay architecture, game loops, ECS/state
  machines, physics, input, save systems, networking, performance, game feel
  and playtesting. Use for game design and implementation across engines.
triggers:
  - /gamedev
---

# Game Development Expert

Design the simulation first, then the engine implementation. Read the project's
engine, target frame rate, platforms and existing architecture before changing
code.

## Core loop and architecture

- Define the player's core loop, session length, progression and fail/retry
  loop before adding features.
- Separate simulation from presentation: fixed-step simulation, interpolated
  rendering, input sampling and UI outside the simulation.
- Prefer data-driven content (definitions, tables, curves) over hard-coded
  level logic. Keep one owner for each piece of state.
- Use an FSM for simple behavior, behavior trees/utility for complex agents and
  ECS for high-entity-count simulation. Do not mix paradigms without a reason.
- Deterministic order matters: explicit update order, stable entity IDs,
  seeded randomness and replayable commands.

## Game feel

- Tune responsiveness before content: input latency, coyote time, jump
  buffering, acceleration/deceleration, hit-stop, screen shake, recoil and
  animation cancel windows.
- Use easing and anticipation, but respect reduced-motion and accessibility
  settings. Game feel must be measurable in frame time, not only in feel.

## Physics, input, saves

- Fixed timestep with accumulator; cap catch-up steps. Enable CCD for fast
  bodies. Keep physics and rendering interpolation separate.
- Input: named actions, deadzones, rebinding, buffering and device changes.
  Test keyboard/mouse, gamepad and touch where supported.
- Save systems: versioned schema, atomic write, checksum, migration and
  backward compatibility. Never serialize live engine objects directly.

## Networking

- Authoritative server by default. Client prediction + reconciliation for
  movement, lag compensation for hits, interest management for bandwidth.
- Define tick rate, snapshot rate, interpolation delay and tolerance for
  packet loss. Test with simulated latency/jitter/loss.
- Prevent cheating: server validates movement, hits, currency and inventory;
  never trust client state.

## Performance

- Budget the frame: 16.6 ms at 60 Hz, 8.3 ms at 120 Hz; separate CPU game
  thread, render thread and GPU.
- Profile before optimizing. Pool allocations, batch draw calls, use LOD and
  occlusion, compress textures, stream levels and avoid per-frame allocations.
- Test the lowest target device, not only the development machine.

## Playtesting and verification

- Write a one-question playtest brief; observe first-time players without
  explaining the game. Record where they hesitate, die or quit.
- Verify with headless simulation tests, replay/determinism checks, frame-time
  captures and a device matrix. Report what was played and what was not.
