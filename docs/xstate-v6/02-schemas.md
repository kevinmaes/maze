# Lesson 2: schemas

A machine tells TypeScript what it holds and which events it accepts. In v5 you do that with `types`, an empty object that TypeScript is told to treat as something else. In v6 you use `schemas`, with one real value for each part, and events become a map keyed by event type.

Pull request: [#1712](https://github.com/kevinmaes/maze/pull/1712)

## Before and after

v5, from [`recursiveBacktracker.machine.ts`](https://github.com/kevinmaes/maze/blob/e7001a1cc64918ed0924a67cb6a7b9a6a644bd7b/src/statechart/recursiveBacktracker.machine.ts#L17-L35):

```ts
types: {} as {
  context: {
    canPlay: boolean;
    // The untouched maze to generate from; `generation` holds progress.
    maze: Maze;
    generation: RecursiveBacktrackerState | null;
  } & AlgorithmGenerationParams;
  input: {
    canPlay: boolean;
    fps: number;
    maze: Maze;
  };
  output: Maze;
  events:
    | { type: 'generation.start' }
    | { type: 'controls.play' }
    | { type: 'controls.pause' }
    | { type: 'controls.step.forward' };
},
```

v6, from [`recursiveBacktracker.v6.machine.ts`](https://github.com/kevinmaes/maze/blob/e7001a1cc64918ed0924a67cb6a7b9a6a644bd7b/src/statechart/recursiveBacktracker.v6.machine.ts#L7-L28):

```ts
schemas: {
  context: types<
    {
      canPlay: boolean;
      // The untouched maze to generate from; `generation` holds progress.
      maze: Maze;
      generation: RecursiveBacktrackerState | null;
    } & AlgorithmGenerationParams
  >(),
  input: types<{
    canPlay: boolean;
    fps: number;
    maze: Maze;
  }>(),
  output: types<Maze>(),
  events: {
    'generation.start': types<void>(),
    'controls.play': types<void>(),
    'controls.pause': types<void>(),
    'controls.step.forward': types<void>(),
  },
},
```

- **Context, input and output** keep the same TypeScript types. Each one is wrapped in `types<…>()`, a helper imported from XState.
- **Events** become keys. The value describes only the payload, the data sent along with the event, so you don't repeat `type`.
- **No payload** is written as `types<void>()`. All four generator events are like this.

## Why it changed

The [announcement](https://stately.ai/blog/2026-11-05-xstate-v6-beta) calls the old form "not really the most idiomatic pattern". When the app runs, all that is left of `types: {} as { … }` is an empty object. Schemas are real values, so tools such as a visual editor can read them, and you can use them to check data at runtime.

## How it works

### An event with a payload

Maze has one, in the app machine, which moves to v6 in a later step. This is the [v5 type](https://github.com/kevinmaes/maze/blob/e7001a1cc64918ed0924a67cb6a7b9a6a644bd7b/src/statechart/app.machine.ts#L37-L40) and its planned v6 form:

```ts
// v5
| {
    type: 'generation.param.set';
    generationParam: { name: string; value: number };
  }

// v6
'generation.param.set': types<{
  generationParam: { name: string; value: number };
}>(),
```

Sending it doesn't change: `actor.send({ type: 'generation.param.set', generationParam })`.

### What TypeScript catches

These are real errors with beta 13.

An unknown event, `send({ type: 'generation.begin' })`:

```text
error TS2322: Type '"generation.begin"' is not assignable to type
'"generation.start" | "controls.play" | "controls.pause" | "controls.step.forward"'.
```

A payload of the wrong type, `value: '30'` instead of `value: 30`:

```text
error TS2322: Type 'string' is not assignable to type 'number'.
```

A payload on an event that has none, `send({ type: 'generation.start', speed: 2 })`:

```text
error TS2353: Object literal may only specify known properties, and 'speed'
does not exist in type '{ type: "generation.start"; }'.
```

### Trap: a leftover `types`

In `createMachine`, a leftover `types` is a type error and creating the machine throws. In `setup`, it is only a type error, so the code still runs. Type checking is what catches it.

### What stays the same

- `setup(…).createMachine(…)`, `createActor`, and context built from `input`.
- The type helpers maze uses: `EventFrom`, `ActorRefFrom` and `SnapshotFrom`.

## Questions and answers

### Can schemas be defined with or without Zod?

Yes, both work. [Zod](https://zod.dev) is a library that describes data and checks it while the app runs. `schemas` accepts any library that follows a shared format called Standard Schema, and Zod does. `types<T>()` needs no library and only informs TypeScript. You can mix them, so one schema can move to Zod later without touching the others.

### Do schemas check data while the app runs?

Not by themselves. You also have to add a validator to `setup`:

```ts
import { standardSchemaValidator } from 'xstate/validation';

setup({ validator: standardSchemaValidator(), schemas: { … } });
```

**Experimental:** XState says this validation "may change in a minor release".

We sent `value: 'fast'` where a number was expected:

| Setup                         | What happened                                |
| ----------------------------- | -------------------------------------------- |
| `types<T>()`                  | Accepted. The bad value reached the context. |
| `types<T>()` with a validator | Accepted. Its check approves everything.     |
| Zod                           | Accepted. Nothing runs the schema.           |
| Zod with a validator          | Rejected. The machine stayed in its state.   |

With Zod and a validator, bad `input` put the actor in an error state.

### Is that validation worth it for maze?

No, not today. Maze's events come from its own typed code, so TypeScript already covers them. Runtime checks help with data from outside, such as a saved maze loaded from a file, and maze has none.

There is a cost too. In our test build, one small Zod object added about 20 kB gzipped, while `types<T>()` added about 0.1 kB. Types such as `Maze` would also have to be written again as Zod schemas.

### Why is there a new file?

v5 and v6 were installed side by side at this point, and [the approach](README.md#the-approach) built the v6 machine in its own file until the app switched over. In this step it had only two states, and `Initializing` did nothing yet.

## Check yourself

<details>
<summary>You use a Zod schema for an event but add no validator. What happens when a bad payload arrives?</summary>

It is accepted. TypeScript still catches mistakes in typed code, but nothing runs the schema until `setup` has a validator.

</details>

## Links

- [Migration guide: schemas replace `types`](https://stately.ai/docs/xstate/v6/xstate-v5-to-v6#3-createmachine-schemas-replace-types)
- [TypeScript: runtime validation](https://stately.ai/docs/xstate/v6/typescript#runtime-validation)
- [XState v6 beta announcement](https://stately.ai/blog/2026-11-05-xstate-v6-beta)

Tested on XState `6.0.0-beta.13` with TypeScript 6.0.3 in strict mode and Zod 4.6.7.

Previous: [Object targets](01-object-targets.md) | [All lessons](README.md) | Next: [Context patches](03-context-patches.md)
