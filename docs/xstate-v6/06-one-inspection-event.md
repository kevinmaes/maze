# Lesson 6: one inspection event

Inspection lets you watch a machine work, step by step. v5 sends a separate event for each kind of step. v6 sends one event per transition, and that event lists every step inside it.

Pull request: [#1716](https://github.com/kevinmaes/maze/pull/1716)

## Before and after

Maze uses inspection in one test. It checks the order of the generator's states, including some that pass too quickly to appear in a snapshot.

v5, from [`recursiveBacktracker.machine.test.ts`](https://github.com/kevinmaes/maze/blob/720cc6b68d4ffdbc408a84422815d9808070f7e7/src/statechart/recursiveBacktracker.machine.test.ts#L92-L99):

```ts
inspect: (event: InspectionEvent) => {
  if (event.type === '@xstate.microstep' && event.actorRef === actor) {
    visitedStates.push(
      (event.snapshot as SnapshotFrom<typeof recursiveBacktrackerMachine>)
        .value
    );
  }
},
```

v6, from [`recursiveBacktracker.v6.machine.test.ts`](https://github.com/kevinmaes/maze/blob/f560766bfa41bba4f796f8d623572e9106c88ae1/src/statechart/recursiveBacktracker.v6.machine.test.ts#L138-L143):

```ts
inspect: (event) => {
  if (event.type !== '@xstate.transition') return;
  for (const { target } of event.microsteps) {
    phases.push(target?.[0]?.key);
  }
},
```

The expected list of 12 states is identical. The v6 test imports no inspection types and no longer needs the `as SnapshotFrom<…>` cast.

## Why it changed

The [announcement](https://stately.ai/blog/2026-11-05-xstate-v6-beta) says there are now two event types "without losing any information". A comment in the package's code adds that the set is kept small so that tools can rely on it.

## How it works

### Five event types became two

| v5 event                                                                   | In v6                                        |
| -------------------------------------------------------------------------- | -------------------------------------------- |
| `@xstate.actor`                                                            | Still there. It announces each new actor.    |
| `@xstate.event`, `@xstate.snapshot`, `@xstate.action`, `@xstate.microstep` | Gone. `@xstate.transition` carries all four. |

For one tiny 3×1 maze, that is 29 events in v5 and 6 in v6.

### A real event

This is one timer tick at a dead end, with long values cut:

```ts
{
  type: '@xstate.transition',
  eventType: 'xstate.timer',
  event: { type: 'xstate.timer', event: { type: 'xstate.after', delay: 'seekWait', … }, … },
  snapshot: { value: 'Advancing', … }, // where it came to rest
  microsteps: [ /* 4 steps, below */ ],
  actions: [{ type: '@xstate.cancel', … }, { type: '@xstate.raise', … }],
  sent: [{ event: { type: 'xstate.after', … }, delay: 50, … }], // the next timer
  rejections: [],
  actorRef, sourceRef, targetRef, rootId
}
```

| Step | Caused by | From           | To (`target[0].key`) |
| ---- | --------- | -------------- | -------------------- |
| 1    | Timer     | `Advancing`    | `Seeking`            |
| 2    | `always`  | `Seeking`      | `Backtracking`       |
| 3    | `always`  | `Backtracking` | `Seeking`            |
| 4    | `always`  | `Seeking`      | `Advancing`          |

The snapshot says `Advancing` before and after this tick. Only `microsteps` shows the backtracking in between.

**Experimental:** the docs say the inspection event types "may change in a minor release". If the shape changes, type checking or this test should fail.

## Checking v6 against v5

`@xstate/codemod`, Stately's migration tool, has two commands that check behavior and change no code:

- `baseline` runs the v5 machine through many event sequences and records its state, context, output and events.
- `verify` replays the same sequences on v6 and compares each step.

Both runs get the same simulated clock and the same seeded random numbers, so any difference is a real one.

| 3×3 maze | Steps compared | Differences |
| -------- | -------------- | ----------- |
| Seed 1   | 8,660          | 0           |
| Seed 2   | 9,039          | 0           |
| Seed 3   | 8,396          | 0           |

### Trap: a passing result can mislead

By default, `verify` stops at 200 sequences. For this machine, all 200 were lists of button presses, and the timer never fired. To test the check itself, we broke a copy of the v6 machine: pausing still sets `canPlay` to `false`, but the timers no longer check it.

| Sequences     | Timer fired | Broken copy                      |
| ------------- | ----------- | -------------------------------- |
| 200 (default) | 0 times     | "equivalent": missed             |
| 425           | 1,334 times | "diverged": 42 differences found |

The second row, like the 3×3 results above, uses a higher limit and more, longer random walks:

```bash
xstate-codemod verify <v5-machine> <v6-machine> --input <3x3-maze.json> \
  --no-simple-paths --max-sequences 2000 --walks 200 --steps 40 --seed 1
```

Every run here needs `--no-simple-paths`. Without it, the tool ran into its 60-second time limit. **Beta:** this was `@xstate/codemod` `0.1.0-beta.4`.

## Questions and answers

### Does the app use inspection?

No. Only this one test does, so players aren't affected.

### Why not check the snapshots instead?

Subscribers are told once, after the machine settles. `Seeking` and `Backtracking` pass before that, so snapshots never show them.

### Is the `verify` check part of the test suite?

No. It is a one-time check, and its baseline file was 84 MB. The result goes in the pull request, and the regular tests keep protecting the machine.

## Check yourself

<details>
<summary>A check compares two machines and reports "equivalent". What should you ask before trusting it?</summary>

Whether it exercised the behavior you care about. Here the default run never fired the timer, so it missed a machine that kept going while paused. Breaking a copy on purpose shows whether the check can fail.

</details>

## Links

- [Inspection](https://stately.ai/docs/xstate/v6/inspection)
- [Migration guide: `baseline` and `verify`](https://stately.ai/docs/xstate/v6/xstate-v5-to-v6#check-behavior-with-baseline-and-verify)
- [XState v6 beta announcement](https://stately.ai/blog/2026-11-05-xstate-v6-beta)

Tested on XState `6.0.0-beta.13` and `5.33.3`. The `verify` runs compared beta 13 with v5 `5.33.5`.

Previous: [One `always` function](05-one-always-function.md) | [All lessons](README.md) | Next: [Messages to a child](07-messages-to-a-child.md)
