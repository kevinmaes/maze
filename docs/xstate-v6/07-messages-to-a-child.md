# Lesson 7: messages to a child

The app machine runs the maze generator as a child: a second machine that it starts, talks to and stops. In v5, `sendTo` was an action listed on a transition. In v6, a transition function queues the message with `enq.sendTo` and returns where to go next.

Pull request: [#1718](https://github.com/kevinmaes/maze/pull/1718)

## Before and after

### Pause

v5, from [`app.machine.ts`](https://github.com/kevinmaes/maze/blob/d4cc839aadd1a1d88ac00116900c4b8dc07d9b0c/src/statechart/app.machine.ts#L97-L126):

```ts
'controls.pause': {
  actions: sendTo('generationAlgorithm', {
    type: 'controls.pause',
  }),
  target: 'Paused',
},
```

v6, from [`app.v6.machine.ts`](https://github.com/kevinmaes/maze/blob/298603ea3007f4397e78b136b7e513ad3a98f207/src/statechart/app.v6.machine.ts#L96-L123):

```ts
'controls.pause': ({ children }, enq) => {
  enq.sendTo(children.generationAlgorithm, {
    type: 'controls.pause',
  });
  return { target: 'Paused' };
},
```

`children` holds the running children by id. Resume and step changed in the same way. Step returns nothing, but it still counts as handled because it called `enq`.

### Telling the parent about its child

`invoke`, which starts the child, is written the same in v5 and v6. What is new is [an entry in `schemas`](https://github.com/kevinmaes/maze/blob/298603ea3007f4397e78b136b7e513ad3a98f207/src/statechart/app.v6.machine.ts#L34-L37) that says what kind of child has that id:

```ts
children: {
  generationAlgorithm:
    types<ActorRefFrom<typeof recursiveBacktrackerMachine>>(),
},
```

With it, TypeScript checks every message. We made two typing mistakes on purpose:

| Mistake                    | v5         | v6 without `children` | v6 with `children` |
| -------------------------- | ---------- | --------------------- | ------------------ |
| Event `'generation.strat'` | Not caught | Not caught            | Error              |
| Child `generationAlgoritm` | Not caught | Not caught            | Error              |

## Why it changed

The [migration guide](https://stately.ai/docs/xstate/v6/xstate-v5-to-v6#the-enq-enqueuer) says `enq` "buffers side effects so the transition function stays pure". Pure means that calling the function changes nothing by itself. We found no reason in the docs for replacing `sendTo` in particular.

## How it works

### What passes between the two machines

```mermaid
sequenceDiagram
  participant A as App machine
  participant G as Generator
  Note over A,G: enter Generating, generator starts
  A->>G: first play: generation.start
  A->>G: pause: controls.pause
  A->>G: step: controls.step.forward
  A->>G: resume: controls.play
  Note over A,G: stop ends this generator
  Note over A,G: new generator, same id
```

### When the queue runs

A transition can return `target` and `context` and also queue work. We logged the order:

1. The transition function runs from start to finish. Nothing is sent yet.
2. The old state's `exit` runs, then the new state's `entry`, then `always`.
3. The queue runs in order. The app already shows its new state when the child gets its event.
4. Subscribers are told once.

### Asking what is possible sends nothing

Maze's controls call `state.can(…)` on every render to decide which buttons work. In v6 that runs these transition functions, so we asked 200 times while a maze was playing. The child received nothing.

| Inside the transition function          | Does the child get it during `can()`? |
| --------------------------------------- | ------------------------------------- |
| `enq.sendTo(children.c, event)`         | No                                    |
| `enq(() => children.c.send(event))`     | No                                    |
| `children.c.send(event)`, without `enq` | **Yes**                               |

### Traps

- **Sending without `enq`.** As the last row shows, `children.c.send(…)` directly in a transition function would press the button just by showing it.
- **A child that isn't running.** In v5, sending to it stopped the app machine with an error. In v6, the event is dropped, the machine carries on, and development builds log a warning.
- **Two running children with the same id.** v6 reports an error. Maze reuses one id, but the old generator always stops first. We tested stop then play, stop while paused, and changing a setting while playing, with no errors.

## Questions and answers

### Why did `generation.start` move?

In v5, `Playing` sent it on [`entry`](https://github.com/kevinmaes/maze/blob/d4cc839aadd1a1d88ac00116900c4b8dc07d9b0c/src/statechart/app.machine.ts#L97-L100), so it was also sent on every resume. The generator ignores it by then, but v6 logs a warning for an ignored event in development. In v6, only [the first play](https://github.com/kevinmaes/maze/blob/298603ea3007f4397e78b136b7e513ad3a98f207/src/statechart/app.v6.machine.ts#L87-L93) sends it:

```ts
'controls.play': ({ children }, enq) => {
  enq.sendTo(children.generationAlgorithm, {
    type: 'generation.start',
  });
  return { target: 'Playing' };
},
```

Players see no difference.

### Can I use the child's id as a string?

Yes. `enq.sendTo('generationAlgorithm', event)` works and is type-checked in the same way. Maze uses `children` because it also lets you check whether the child is there.

### Why doesn't stop send a message?

It doesn't need to. Stop leaves the `Generating` state, and leaving the state that invoked a child stops that child.

## Check yourself

<details>
<summary>A transition calls <code>enq.sendTo(…)</code> and then returns nothing. Is the event handled?</summary>

Yes. Calling `enq` counts as handling the event, so `can()` is `true` and the machine stays in its state. That is how step works.

</details>

## Links

- [Migration guide: the `enq` enqueuer](https://stately.ai/docs/xstate/v6/xstate-v5-to-v6#the-enq-enqueuer)
- [Migration guide: sending to a missing target](https://stately.ai/docs/xstate/v6/xstate-v5-to-v6#sending-to-a-missing-target)
- [When effects run](https://stately.ai/docs/xstate/v6/how-xstate-runs-machines#when-effects-run)
- [Referencing the child](https://stately.ai/docs/xstate/v6/invoke#referencing-the-child)
- [Checking events](https://stately.ai/docs/xstate/v6/states#checking-events)

Tested on XState `6.0.0-beta.13` and `5.33.3`.

Previous: [One inspection event](06-one-inspection-event.md) | [All lessons](README.md) | Next: [The child's result](08-the-childs-result.md)
