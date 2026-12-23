# Lesson 3: context patches

Context is the data a machine remembers. In v5 you change it by wrapping the new values in `assign`. In v6, a plain function returns a patch, an object with only the keys that change, and XState merges it into the context.

Pull request: [#1713](https://github.com/kevinmaes/maze/pull/1713)

## Before and after

### Play and pause

v5, from [`recursiveBacktracker.machine.ts`](https://github.com/kevinmaes/maze/blob/8710c642fb0aa3a6439a2ad40b0ca3b9f0ebc788/src/statechart/recursiveBacktracker.machine.ts#L73-L82):

```ts
on: {
  'controls.play': {
    actions: assign({ canPlay: true }),
    target: '.Seeking',
  },
  'controls.pause': {
    actions: assign({ canPlay: false }),
  },
  'controls.step.forward': { target: '.Seeking' },
},
```

v6, from [`recursiveBacktracker.v6.machine.ts`](https://github.com/kevinmaes/maze/blob/8710c642fb0aa3a6439a2ad40b0ca3b9f0ebc788/src/statechart/recursiveBacktracker.v6.machine.ts#L41-L48):

```ts
on: {
  'controls.play': () => ({
    target: '.Seeking',
    context: { canPlay: true },
  }),
  'controls.pause': () => ({ context: { canPlay: false } }),
  'controls.step.forward': { target: '.Seeking' },
},
```

Stepping changes no context, so it stays a plain object.

### Work done on entering a state

In v5, the state names an action, and [`setup` defines it](https://github.com/kevinmaes/maze/blob/8710c642fb0aa3a6439a2ad40b0ca3b9f0ebc788/src/statechart/recursiveBacktracker.machine.ts#L43-L61) further up:

```ts
// in setup
findNeighbors: assign({
  generation: ({ context: { generation } }) =>
    generation && findNeighbors(generation),
}),

// in the Seeking state
entry: 'findNeighbors',
```

In v6, the logic sits [in the state that uses it](https://github.com/kevinmaes/maze/blob/8710c642fb0aa3a6439a2ad40b0ca3b9f0ebc788/src/statechart/recursiveBacktracker.v6.machine.ts#L56-L77):

```ts
Seeking: {
  entry: ({ context: { generation } }) => ({
    context: { generation: generation && findNeighbors(generation) },
  }),
  always: { target: 'Advancing' },
},
```

`Initializing` and `Advancing` changed in the same way. (`always` gets its condition back in [lesson 5](05-one-always-function.md).)

## Why it changed

The [announcement](https://stately.ai/blog/2026-11-05-xstate-v6-beta) says the v5 way was "a lot of API to learn", and that "logic that belonged together was split across separate properties". It adds: "When there are three ways to update context, humans have to learn all three".

## How it works

### What you return decides what happens

| You return                           | What happens                                                                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `{ context: { canPlay: false } }`    | Only `canPlay` changes. Other keys keep their values.                                                                                        |
| `{ context: { generation: { … } } }` | The whole `generation` object is replaced. The merge is one level deep.                                                                      |
| `{ target, context }`                | Both happen. The new state's `entry` already sees the new context.                                                                           |
| Nothing, from a transition           | The event isn't handled, unless the function queued a side effect with `enq`, its second argument. See [lesson 4](04-conditions-as-code.md). |
| Nothing, from `entry`                | The context stays the same.                                                                                                                  |

An `entry` function can return `context` but not `target`.

### Transition functions can run without a transition

We counted calls on beta 13:

| What the code does    | Transition function           | Entry function |
| --------------------- | ----------------------------- | -------------- |
| `actor.send(event)`   | Runs once                     | Runs once      |
| `snapshot.can(event)` | Runs once, result thrown away | Doesn't run    |

`can()` asks "would this event do anything?", and v6 has to call the function to find out. Maze's [controls](https://github.com/kevinmaes/maze/blob/8710c642fb0aa3a6439a2ad40b0ca3b9f0ebc788/src/components/Controls/Controls.tsx#L124-L128) ask this on every render. So a transition function should only calculate and return, never cause side effects.

### Traps

- **Old syntax.** `assign` is no longer exported. A string `entry`, or an `actions` key on a transition, throws when the machine is created.
- **Changing context in place.** Code such as `context.list.push(2)` fails differently in each build. In development, context is frozen, so it throws and the actor stops with an error. In production, the write succeeds and also changes older snapshots. Maze is safe, because its algorithm functions return new objects.
- **A misspelled key next to a correct one.** TypeScript reports a misspelled key on its own, but in beta 13 it missed one that sat beside a valid key.

### What stays the same

The algorithm functions `init`, `findNeighbors` and `advance` didn't change. In tests with the same random numbers, v5 and v6 gave the same results.

## Questions and answers

### Can we keep named actions?

Yes. `setup({ actions })` still exists, but a named action is now a plain function that you call yourself and whose result you return:

```ts
entry: ({ actions, context }) => actions.setCurrentStartCell(context.maze),
```

Maze doesn't use them. Each action was used once and never swapped out, and the real work already has names. If you do use them, avoid `enq(actions.setCurrentStartCell, …)`, which runs it as a side effect and ignores the context it returns.

### Is it safe to use `Date.now()` and `Math.random()` here?

It works for maze, but the docs advise against it. If you replay the same events, you get different results. We saw this: the same step, calculated repeatedly from one snapshot, chose different cells.

Maze never replays events, and both calls are in `entry`, where `can()` doesn't reach them. So they stay, as in v5. If maze ever wants repeatable or shareable mazes, it could keep a random seed in context.

### Do I need a function for a fixed value?

No. In beta 13, `{ target: '.Seeking', context: { canPlay: true } }` also works as a plain object. Maze uses functions wherever context changes, so all of those places look alike.

## Check yourself

<details>
<summary>Context is <code>{ canPlay: true, fps: 20 }</code>. A transition returns <code>{ context: { canPlay: false } }</code>. What is <code>fps</code> now?</summary>

Still 20. The patch replaces only the keys it contains.

</details>

## Links

- [Migration guide: inline functions replace action creators](https://stately.ai/docs/xstate/v6/xstate-v5-to-v6#1-inline-functions-replace-action-creators)
- [Update context](https://stately.ai/docs/xstate/v6/context#update-context)
- [Using named sources](https://stately.ai/docs/xstate/v6/setup-and-provide#using-named-sources)
- [Determinism constraints](https://stately.ai/docs/xstate/v6/durable-execution#determinism-constraints)

Tested on XState `6.0.0-beta.13` and `5.33.3`.

Previous: [Schemas](02-schemas.md) | [All lessons](README.md) | Next: [Conditions as code](04-conditions-as-code.md)
