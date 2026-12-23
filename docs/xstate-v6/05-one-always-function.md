# Lesson 5: one `always` function

`always` means "move on without waiting for an event". In v5 it can be an array of guarded transitions, and the first one whose guard passes wins. In v6 it is one function: the first `return` that runs wins, and the last line is the fallback.

Pull request: [#1715](https://github.com/kevinmaes/maze/pull/1715)

## Before and after

v5, from [`recursiveBacktracker.machine.ts`](https://github.com/kevinmaes/maze/blob/720cc6b68d4ffdbc408a84422815d9808070f7e7/src/statechart/recursiveBacktracker.machine.ts#L98-L120), with its [guards in `setup`](https://github.com/kevinmaes/maze/blob/720cc6b68d4ffdbc408a84422815d9808070f7e7/src/statechart/recursiveBacktracker.machine.ts#L36-L42):

```ts
// in setup
'reached a dead end': ({ context: { generation } }) =>
  generation !== null && isDeadEnd(generation),
'back at the start': ({ context: { generation } }) =>
  generation !== null && isBackAtStart(generation),

// in the Seeking state
always: [
  { guard: 'reached a dead end', target: 'Backtracking' },
  { target: 'Advancing' },
],

// in the Backtracking state
always: [
  { guard: 'back at the start', target: 'Finished' },
  { target: 'Seeking' },
],
```

v6, from [`recursiveBacktracker.v6.machine.ts`](https://github.com/kevinmaes/maze/blob/720cc6b68d4ffdbc408a84422815d9808070f7e7/src/statechart/recursiveBacktracker.v6.machine.ts#L78-L115):

```ts
// in the Seeking state
always: ({ context: { generation } }) => {
  if (generation && isDeadEnd(generation)) {
    return { target: 'Backtracking' };
  }
  return { target: 'Advancing' };
},

// in the Backtracking state
always: ({ context: { generation } }) => {
  if (generation && isBackAtStart(generation)) {
    return { target: 'Finished' };
  }
  return { target: 'Seeking' };
},
```

The `generation &&` check is there because `generation` is null until the maze starts.

This completes the v6 generator:

```mermaid
stateDiagram-v2
  idle: Generation Idle
  [*] --> idle
  idle --> Initializing: generation.start
  Initializing --> Seeking: timer, if playing
  Seeking --> Backtracking: dead end
  Seeking --> Advancing: otherwise
  Advancing --> Seeking: timer, if playing
  Backtracking --> Finished: back at the start
  Backtracking --> Seeking: otherwise
  Finished --> [*]
```

Play and step also go to `Seeking`, from any state except `Finished`.

## Why it changed

We found no reason in the docs for this change on its own. It follows the same rule as the last two lessons: one function decides, using plain JavaScript.

## How it works

### `entry` runs first, then `always`

When the machine enters a state:

1. `entry` runs, and the context it returns is applied.
2. `always` runs and sees that new context.
3. Subscribers are told once, after the machine settles.

Maze depends on this order. In `Seeking`, `entry` finds the free neighbors, and then `always` checks whether there were any.

`always` is also checked again after later events, for as long as the machine stays in that state. Returning nothing means "stay here". Maze's two functions always return a target, so the machine never rests in `Seeking` or `Backtracking`.

### Finishing

The [root `output`](https://github.com/kevinmaes/maze/blob/720cc6b68d4ffdbc408a84422815d9808070f7e7/src/statechart/recursiveBacktracker.v6.machine.ts#L47) is the same line in v5 and v6:

```ts
output: ({ context }) => context.generation?.maze ?? context.maze,
```

When the machine reaches `Finished`, its status becomes `done`, the output is calculated once, and later events are ignored.

New in v6: if the root has no `output`, the final state's own `output` is used. In v5 the result was `undefined`. Maze sets it on the root, so nothing changes here.

### Long chains of steps

At a dead end, maze walks back one cell at a time without waiting for the timer. Each cell takes two internal steps, called microsteps: into `Backtracking` and back to `Seeking`. The last tick walks all the way back to the start.

We measured a 25×25 maze, the largest the controls allow:

| Chain                                            | Microsteps |
| ------------------------------------------------ | ---------- |
| Typical last tick (median of 2,500 random mazes) | 65         |
| Longest in those 2,500 mazes                     | 431        |
| Longest possible, one path through all 625 cells | 1,251      |

**Beta:** the migration guide disagrees with itself about long chains. One section says that more than 1,000 microsteps is an error, and another says that it only logs a warning in development builds. In beta 13 it only warned. We forced the longest chain, and the maze still finished.

### Traps

- **A leftover array** is a type error. If an item in it has a `guard`, creating the machine throws. **Beta:** an array without guards still ran in beta 13, so don't rely on a crash to find one.
- **An endless loop.** If `always` returns only `{ context }` every time, it runs again and again. Make sure that it ends up returning a target or nothing.

## Questions and answers

### Does the order of the `if` statements matter?

Yes, just as the order of the array did. Put the most specific condition first and the fallback last.

### Does v6 behave the same as v5 here?

Yes, in everything we compared. We ran both machines on 3,020 seeded mazes, 1,500 of them with random pauses, steps and plays. State, context, output and the number of random calls matched every time.

### Is v6 slower?

A little, but not enough to notice. These are times for a 25×25 maze:

|                                    | v5      | v6      |
| ---------------------------------- | ------- | ------- |
| Last tick, production (median)     | 0.24 ms | 0.49 ms |
| Last tick, development (median)    | 0.25 ms | 1.59 ms |
| Longest possible chain, production | 5 ms    | 10 ms   |

At the default speed there are 50 ms between ticks. We measured in Node on one computer, without drawing, so treat these as rough numbers.

### Why not keep the guard names?

The functions already have clear names. `isDeadEnd(generation)` says as much as `'reached a dead end'`, and you can jump straight to its code.

## Check yourself

<details>
<summary>What would happen if <code>Seeking</code> had only the dead-end <code>if</code>, without the last <code>return</code>?</summary>

With free neighbors, the function would return nothing, so the machine would stay in `Seeking`. `Seeking` has no timer, so the maze would stop growing until someone pressed play or step, and then it would stop in the same place again.

</details>

## Links

- [Migration guide: `always`, function form](https://stately.ai/docs/xstate/v6/xstate-v5-to-v6#15-always-eventless-transitions-function-form)
- [Migration guide: microstep limit](https://stately.ai/docs/xstate/v6/xstate-v5-to-v6#microstep-limit)
- [Completing the machine](https://stately.ai/docs/xstate/v6/final-states#completing-the-machine)

Tested on XState `6.0.0-beta.13` and `5.33.3`.

Previous: [Conditions as code](04-conditions-as-code.md) | [All lessons](README.md) | Next: [One inspection event](06-one-inspection-event.md)
