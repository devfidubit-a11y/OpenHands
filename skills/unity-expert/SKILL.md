---
name: unity-expert
description: >
  Unity 6 LTS expert for C# gameplay, URP/HDRP, Addressables, Input System,
  physics, animation, profiling, multiplayer, mobile/console builds and
  production hardening. Use for Unity implementation, review and optimization.
triggers:
  - /unity
---

# Unity Expert

Read `ProjectSettings/ProjectVersion.txt`, the render pipeline assets, package
manifest and target platforms before proposing code. Unity 6.7 LTS (6000.7) is
the current LTS family at the time of writing; Unity 7 is in beta. Do not
upgrade a production project without an explicit request and a migration plan.

Official references:

- Unity 6.7 Manual: https://docs.unity3d.com/6000.7/Documentation/Manual/index.html
- Scripting API: https://docs.unity3d.com/6000.7/Documentation/ScriptReference/
- URP: https://docs.unity3d.com/Packages/com.unity.render-pipelines.universal@latest
- HDRP: https://docs.unity3d.com/Packages/com.unity.render-pipelines.high-definition@latest
- Addressables: https://docs.unity3d.com/Packages/com.unity.addressables@latest
- Input System: https://docs.unity3d.com/Packages/com.unity.inputsystem@latest
- Netcode for GameObjects: https://docs-multiplayer.unity3d.com/

## C# scripting

- Keep MonoBehaviour lifecycle explicit: `Awake` for self-init, `OnEnable` for
  subscriptions, `Start` for scene dependencies, `Update` only for frame work,
  `FixedUpdate` for physics, `OnDisable`/`OnDestroy` for cleanup.
- Cache components and references; avoid `Find`, `GetComponent` and allocations
  in hot loops. Prefer `TryGetComponent`.
- Serialize with `[SerializeField]` and validate in `OnValidate`. Do not mutate
  serialized state in the constructor. Respect domain reload/enter play mode.
- Use `Awaitable`/`UniTask`/coroutines carefully; cancel on destroy and never
  touch destroyed objects after an await.
- Prefer composition and interfaces over deep MonoBehaviour inheritance.

## Rendering and content

- Choose URP for scalable/mobile pipelines and HDRP for high-end targets. Keep
  one pipeline per project unless the product explicitly supports both.
- Enable SRP Batcher, GPU instancing and static batching where measured; avoid
  breaking batching with per-material property blocks.
- Use LOD groups, occlusion culling, lightmap/light-probe budgets, texture
  compression, mipmaps and Addressables groups. Audit shader variants.
- Use Shader Graph for team-facing effects and handwritten HLSL for hot paths;
  always check the target platform and shader model.

## Physics, input and animation

- Use Rigidbody/Rigidbody2D for continuous forces and CharacterController or
  custom kinematic movement for responsive character control.
- Configure collision layers/masks, interpolation and collision detection
  (continuous for fast objects). Avoid moving colliders in `Update`.
- Use the Input System action maps, control schemes and rebinding; support
  gamepad/keyboard/touch and runtime device changes.
- Animator: state machines, blend trees, Avatar masks, root motion and IK.
  Keep gameplay state out of the Animator; drive it from explicit state.

## Performance and builds

- Profile with the Unity Profiler, Frame Debugger, Memory Profiler and Profile
  Analyzer. Measure on the lowest target device.
- Reduce GC: pool objects, reuse collections, avoid LINQ/foreach allocations in
  hot paths, use `Burst`/Jobs for CPU-heavy simulation.
- Build Profiles + IL2CPP for release, managed stripping with `link.xml` when
  reflection requires it, Addressables for content, and platform-specific
  quality settings.
- Test a real player build, not only the Editor. Check startup time, memory
  peaks, scene transitions and platform input.

## Verification

- EditMode/PlayMode tests for pure logic and scene behavior; headless build for
  CI; profiler captures before/after for performance work.
- Report Unity version, render pipeline, target platform, device and checks not
  run. Never claim a mobile/console pass from Editor-only testing.
