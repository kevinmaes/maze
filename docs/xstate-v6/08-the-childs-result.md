# Lesson 8: the child's result

When the generator finishes, it hands the finished maze to the app machine. `onDone` receives it. In v5, `onDone` listed an action and a target. In v6 it is a function, like every other transition: it reads the result from the event and returns the next state and the new context together.

Pull request: [#1719](https://github.com/kevinmaes/maze/pull/1719)

## Before and after

v5, from [`app.machine.ts`](https://github.com/kevinmaes/maze/blob/d4cc839aadd1a1d88ac00116900c4b8dc07d9b0c/src/statechart/app.machine.ts#L84-L88):

```ts
onDone: {
  // Keep the finished maze for drawing after the algorithm actor stops.
  actions: assign({ maze: ({ event }) => event.output }),
  target: 'Done',
},
```

v6, from [`app.v6.machine.ts`](https://github.com/kevinmaes/maze/blob/d7cb688b5fe6881bd3edce858a6243da5d0c15ab/src/statechart/app.v6.machine.ts#L83-L87):

```ts
// Keep the finished maze for drawing after the algorithm actor stops.
onDone: ({ event }) => ({
  target: 'Done',
  context: { maze: event.output },
}),
```

[`Done` and restart](https://github.com/kevinmaes/maze/blob/d7cb688b5fe6881bd3edce858a6243da5d0c15ab/src/statechart/app.v6.machine.ts#L131-L135) are the same in both versions:

```ts
Done: {
  on: {
    'app.restart': { target: '#app.Idle' },
  },
},
```

This completes the v6 app machine.

## Why it changed

We found no separate reason in the docs. `onDone` is a transition, so it follows the same rule as [lesson 3](03-context-patches.md): one function returns everything that changes.

## How it works

### Where the result comes from

The generator's root `output` picks what to hand over, as [lesson 5](05-one-always-function.md) showed. The app machine reads it as `event.output`. TypeScript knows it is a `Maze`, because the generator is registered in `setup({ actors })` and declares `output: types<Maze>()`. Returning `event.output.cells` by mistake is a type error, in v5 as well.

### The whole cycle

```mermaid
sequenceDiagram
  participant A as App machine
  participant G as Generator
  Note over A,G: enter Generating, generator starts
  A->>G: first play: generation.start
  Note over G: visits cells until Finished
  G-->>A: done, with the finished maze
  Note over A: go to Done, save the maze
  Note over G: gone from children
  Note over A: restart goes to Idle, which makes a blank maze
  Note over A,G: new generator, same id
```

### Does the finished maze ever disappear?

No. The [canvas](https://github.com/kevinmaes/maze/blob/d4cc839aadd1a1d88ac00116900c4b8dc07d9b0c/src/components/Stage/Stage.tsx#L31-L42) draws the generator's maze while there is a generator, and the app's own maze after that. We logged each update during the last tick of a 5×5 maze:

| Update             | Generator in `children` | App's own maze | Drawn cells |
| ------------------ | ----------------------- | -------------- | ----------- |
| Generator finishes | Yes                     | Blank          | 25 of 25    |
| App goes to `Done` | No                      | Finished       | 25 of 25    |

v5 and v6 gave the same two updates. Returning `target` and `context` together is what closes the gap: the maze is saved in the same update that removes the generator.

### Restart

Restart goes to `Idle`, which makes a blank maze and moves straight on to `Generating`. That starts a new generator with the same id. The old one is already gone, so the ids don't clash.

### Traps

- **When the child leaves `children`.** v6 removes a finished child as soon as its done event is handled. v5 kept it until the machine left the state that invoked it. Maze leaves that state at once, so it sees no difference. If your `onDone` has no `target`, read the result from `event.output`, not from the child.
- **A child that fails.** `onDone` only runs on success. Without `onError`, a failing child also stops its parent with an error. We tested this in both versions, with the same result.

## Questions and answers

### Should maze handle a failing generator?

Not as part of this migration. v5 behaves the same way, and the generator only calculates, so it could fail only because of a bug. Adding `onError` later would be a change for players, such as showing a message.

### Does the sound change?

No. The [audio code](https://github.com/kevinmaes/maze/blob/d4cc839aadd1a1d88ac00116900c4b8dc07d9b0c/src/components/Audio/Audio.tsx#L82-L115) listens to the generator. It hears the same updates, apart from one repeat on each resume that v6 no longer sends. That repeat reported the same cell, so it never changed the note.

### Do the complete machines behave the same?

Yes. We ran both app machines, generators included, through 850 random sessions with 520,850 steps, 1,562 finished mazes and 1,466 restarts. States, context, mazes, random numbers and enabled buttons matched after every step. The only difference is the resume message that [lesson 7](07-messages-to-a-child.md) removed on purpose.

### Can Stately's `verify` check a machine with a child?

Yes, with one catch: it replaces a named child with a stand-in, so the real generator doesn't run. We checked it that way, and then with the real generator written directly into `invoke`. The only difference it found was the same resume message. When we put that message back, it reported "equivalent".

**Beta:** this was `@xstate/codemod` `0.1.0-beta.4`.

## Check yourself

<details>
<summary>What would players see if <code>onDone</code> returned only <code>{ target: 'Done' }</code>?</summary>

The finished maze would vanish. In `Done` there is no generator to draw from, and the app's own maze would still be the blank one it started with.

</details>

## Links

- [Invoke properties](https://stately.ai/docs/xstate/v6/invoke#invoke-properties)
- [Completing the machine](https://stately.ai/docs/xstate/v6/final-states#completing-the-machine)
- [Migration guide: completed children are removed](https://stately.ai/docs/xstate/v6/xstate-v5-to-v6#completed-children-are-removed)
- [Error precedence](https://stately.ai/docs/xstate/v6/lifecycle-and-errors#error-precedence)

Tested on XState `6.0.0-beta.13` and `5.33.3`. The `verify` runs used v5 `5.33.5`.

Previous: [Messages to a child](07-messages-to-a-child.md) | [All lessons](README.md)
