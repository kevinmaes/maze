# Lesson 4: conditions as code

A guard is a condition that decides whether a transition may happen. In v5 it is a separate `guard` property. In v6 the transition function decides for itself: return a target to move, or return nothing to stay where you are.

Pull request: [#1714](https://github.com/kevinmaes/maze/pull/1714)

## Before and after

After each cell, the generator waits a moment and then moves on, but only if it isn't paused.

v5, from [`recursiveBacktracker.machine.ts`](https://github.com/kevinmaes/maze/blob/ebfa8734b603142b813ec285bd0596720c8c48be/src/statechart/recursiveBacktracker.machine.ts#L105-L113). The guard is [defined in `setup`](https://github.com/kevinmaes/maze/blob/ebfa8734b603142b813ec285bd0596720c8c48be/src/statechart/recursiveBacktracker.machine.ts#L36-L42) and used by name:

```ts
// in setup
'can play': ({ context }) => context.canPlay,

// in the states
Advancing: {
  entry: 'pickNextCell',
  after: {
    seekWait: {
      guard: 'can play',
      target: 'Seeking',
    },
  },
},
```

v6, from [`recursiveBacktracker.v6.machine.ts`](https://github.com/kevinmaes/maze/blob/ebfa8734b603142b813ec285bd0596720c8c48be/src/statechart/recursiveBacktracker.v6.machine.ts#L80-L92):

```ts
Advancing: {
  entry: ({ context: { generation } }) => ({
    context: {
      generation: generation && advance(generation, { now: Date.now() }),
    },
  }),
  after: {
    seekWait: ({ context }) => {
      if (!context.canPlay) return;
      return { target: 'Seeking' };
    },
  },
},
```

`Initializing` has the same timer. In v5 it used an inline guard, while `Advancing` used a named one for the same check. In v6 both read the same.

The delay itself didn't change:

```ts
delays: {
  seekWait: ({ context: { fps } }) => 1000 / fps,
},
```

## Why it changed

The [announcement](https://stately.ai/blog/2026-11-05-xstate-v6-beta) says conditions are now "plain JavaScript (`if`, `&&`, `||`, `!`)". TypeScript can follow them too: after `if (!generation) return;`, it knows that `generation` isn't null on the lines below.

## How it works

### Returning nothing isn't the same as returning `{}`

We gave a parent state and its child a handler for the same event, then changed what the child returned:

| The child returns            | What happens                                                              |
| ---------------------------- | ------------------------------------------------------------------------- |
| Nothing                      | The child declines. The parent's handler runs.                            |
| `{}`                         | The child handles the event and changes nothing. The parent doesn't run.  |
| `{ context }`                | The child updates context and stays in its state. The parent doesn't run. |
| Nothing, after calling `enq` | It counts as handled. The parent doesn't run.                             |

If nobody handles an event, `snapshot.can(event)` is `false`. So check the condition first, and return nothing when you mean "no".

### When each part of the timer runs

```mermaid
sequenceDiagram
  participant S as Advancing
  participant T as Timer
  Note over S: entry runs, context is updated
  S->>T: seekWait is calculated once
  Note over T: 50 ms at 20 fps
  T->>S: the after function runs once
  alt playing
    Note over S: go to Seeking
  else paused
    Note over S: stay in Advancing
  end
```

- **On entry,** the delay is calculated once. Changing `fps` during the wait doesn't move that timer. The next one uses the new value.
- **When the timer fires,** the function reads the context at that moment. That is how a pause made during the wait takes effect.
- **If the function declines,** the timer doesn't try again. In maze, pressing play goes to `Seeking`, which leads to a new timer.

### Traps

- **A leftover `guard`** is a type error, and creating the machine throws.
- **A misspelled delay name** is now a type error (`Delay 'seekWiat' is not declared in delays.`). In our v5 test, the timer fired immediately instead.

### What stays the same

If the timer is already running when you pause, it still fires once and is declined. We counted how often the machine notifies its subscribers:

| Moment                    | v5  | v6  |
| ------------------------- | --- | --- |
| When you pause            | 1   | 1   |
| When the last timer fires | 1   | 1   |
| During the next second    | 0   | 0   |

Maze's [`Stage.tsx`](https://github.com/kevinmaes/maze/blob/ebfa8734b603142b813ec285bd0596720c8c48be/src/components/Stage/Stage.tsx#L46-L58) schedules a redraw for each notification, so the canvas draws once more after a pause, in both versions. We counted notifications, not drawn frames. The maze itself doesn't change.

## Questions and answers

### Should conditions be named or inline?

Inline, for maze. `context.canPlay` already says what it means. Named guards still exist, as plain functions that you call with values:

```ts
guards: { 'can play': (canPlay: boolean) => canPlay },

seekWait: ({ context, guards }) => {
  if (!guards['can play'](context.canPlay)) return;
  return { target: 'Seeking' };
},
```

They help when several states share a complex rule, or when a test needs to swap a rule out.

### Do inline conditions disappear from Stately's diagrams?

Not in our test. We gave a small example to Stately's tool that reads machines from source code, and it found the condition both ways: as `context.on` when inline, and as `guards['is on'](context.on)` when named.

### Why write `return;` instead of `return undefined;`?

They do the same thing. The short form reads well as "stop here, nothing happens".

### Was the v6 generator finished after this step?

No. It visited one cell per tick, paused and stepped, but it got stuck at its first dead end. [Lesson 5](05-one-always-function.md) adds backtracking and the finish. The app was still on v5, so players never saw this.

## Check yourself

<details>
<summary>A child state should block an event so that its parent never sees it. What should the child's function return?</summary>

`{}`. It means "handled, nothing changes". Returning nothing would pass the event on to the parent.

</details>

## Links

- [Migration guide: guards](https://stately.ai/docs/xstate/v6/xstate-v5-to-v6#2-guards)
- [Named guards](https://stately.ai/docs/xstate/v6/guards#named-guards)
- [Named delays](https://stately.ai/docs/xstate/v6/delays#named-delays)

Tested on XState `6.0.0-beta.13` and `5.33.3`.

Previous: [Context patches](03-context-patches.md) | [All lessons](README.md) | Next: [One `always` function](05-one-always-function.md)
