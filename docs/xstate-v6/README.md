# XState v5 to v6, one idea at a time

Maze runs its app and its maze generator as state machines built with [XState](https://stately.ai/docs/xstate/v6/xstate-v5-to-v6). These pages are study notes from moving them from v5 to v6. Each page takes one idea, shows maze's real code before and after, and explains what we measured along the way.

The full plan is in [issue #1709](https://github.com/kevinmaes/maze/issues/1709).

## The migration in short

In v5, a machine is mostly configuration: you name guards and actions, define them in `setup`, and wrap context changes in `assign`. In v6, a transition can be a plain function. It reads the context, decides with `if`, and returns what should change.

```ts
// v5
'controls.play': {
  actions: assign({ canPlay: true }),
  target: '.Seeking',
},

// v6
'controls.play': () => ({
  target: '.Seeking',
  context: { canPlay: true },
}),
```

The [v6 announcement](https://stately.ai/blog/2026-11-05-xstate-v6-beta) says most of the breaking changes "come from wanting one obvious way to do each thing".

## Lessons

| Lesson                                                | v5                                | v6                                             | Pull request                                         |
| ----------------------------------------------------- | --------------------------------- | ---------------------------------------------- | ---------------------------------------------------- |
| [1. Object targets](01-object-targets.md)             | `'Playing'`                       | `{ target: 'Playing' }`                        | [#1711](https://github.com/kevinmaes/maze/pull/1711) |
| [2. Schemas](02-schemas.md)                           | `types: {} as { … }`              | `schemas: { … }`                               | [#1712](https://github.com/kevinmaes/maze/pull/1712) |
| [3. Context patches](03-context-patches.md)           | `assign({ … })`                   | `return { context: { … } }`                    | [#1713](https://github.com/kevinmaes/maze/pull/1713) |
| [4. Conditions as code](04-conditions-as-code.md)     | `guard: 'can play'`               | `if (!context.canPlay) return;`                | [#1714](https://github.com/kevinmaes/maze/pull/1714) |
| [5. One `always` function](05-one-always-function.md) | An array of guarded transitions   | One function with `if` and `return`            | [#1715](https://github.com/kevinmaes/maze/pull/1715) |
| [6. One inspection event](06-one-inspection-event.md) | An event per step                 | One event that lists its steps                 | [#1716](https://github.com/kevinmaes/maze/pull/1716) |
| [7. Messages to a child](07-messages-to-a-child.md)   | `actions: sendTo('child', event)` | `enq.sendTo(children.child, event)`            | [#1718](https://github.com/kevinmaes/maze/pull/1718) |
| [8. The child's result](08-the-childs-result.md)      | `onDone: { actions, target }`     | `onDone: ({ event }) => ({ target, context })` | [#1719](https://github.com/kevinmaes/maze/pull/1719) |

Step 1 in the issue only added end-to-end tests ([#1710](https://github.com/kevinmaes/maze/pull/1710)), so lessons 1 to 6 are steps 2 to 7. Lessons 7 and 8 share step 8. Step 9 switched the app to v6.

## The approach

The app now runs on v6. Until the last step, both versions were installed side by side. The second one had another name, called an alias, so each file picked its version through its import:

```json
"xstate": "5.33.3",
"xstate-v6": "npm:xstate@6.0.0-beta.13"
```

- **The app stayed on v5** until the last step. Its React package, `@xstate/react` 6, needs XState 5, and version 7 needs XState 6, so they had to change together.
- **The v6 machines grew next to the v5 ones.** Until the last step, only tests used them.
- **The last step switched the app over.** It upgraded both packages, moved the v6 machines into the original files, and removed the alias and the v5 code. No component had to change.

```mermaid
flowchart LR
  subgraph before["During the migration"]
    app["App"] --> v5["v5 machines"]
    tests["Tests"] --> v5
    tests --> v6["v6 machines"]
  end
  subgraph now["Now"]
    app2["App"] --> final["v6 machines"]
    tests2["Tests"] --> final
  end
  before --> now
```

### Were steps merged one by one, or kept on a long-running branch?

One by one. Each step was a small pull request merged into `dev`. That was safe because the app didn't import the v6 files yet, so an unfinished v6 machine couldn't affect players. It also avoided a big branch that drifts away from `dev`. Only the last step, the switch itself, had to change everything at once.

### Were all the machines really duplicated?

Yes, but only for a while, and there were only two. The maze generator (`recursiveBacktracker`) was copied first, over lessons 2 to 5. The app machine followed in lessons 7 and 8. The last step left one copy of each.

The copies didn't make the migration safe by themselves. The tests did. The copies let us compare both versions while the app kept working.

### Can a v5 machine run a v6 machine?

We found no documentation that says so, so maze never mixes them. The app machine starts the generator, which is why both switched in the same step.

## About these notes

- Behavior was tested in December 2026 on XState `6.0.0-beta.13` and `5.33.3`, with TypeScript 6.0.3 in strict mode. v6 was still a beta, so details may change before the stable release.
- **Beta** marks behavior we saw in beta 13 that the docs contradict or don't promise. **Experimental** marks features that XState itself labels that way.
- Code links point to fixed commits, so they still work now that the v5 files are gone.
