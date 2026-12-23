# Lesson 1: object targets

In v5, a transition can be a bare string, such as `'Playing'`. In v6 it must be an object with a `target`. The v6 types also expect `tags` to be an array. v5 already accepts both of the new forms, so maze made this change while still on v5.

Pull request: [#1711](https://github.com/kevinmaes/maze/pull/1711)

## Before and after

### The maze generator

Two string targets changed in [`recursiveBacktracker.machine.ts`](https://github.com/kevinmaes/maze/blob/62fa0307fc436481dc172a3a725674bde8c7bcc4/src/statechart/recursiveBacktracker.machine.ts#L73-L88) ([before](https://github.com/kevinmaes/maze/blob/744795dfffbc18565a8941bbcb146007dd7b0e72/src/statechart/recursiveBacktracker.machine.ts#L73-L88)):

```diff
-      'controls.step.forward': '.Seeking',
+      'controls.step.forward': { target: '.Seeking' },
```

```diff
-          'generation.start': 'Initializing',
+          'generation.start': { target: 'Initializing' },
```

### The app machine

Five string targets and two string tags changed in [`app.machine.ts`](https://github.com/kevinmaes/maze/blob/62fa0307fc436481dc172a3a725674bde8c7bcc4/src/statechart/app.machine.ts#L60-L134) ([before](https://github.com/kevinmaes/maze/blob/744795dfffbc18565a8941bbcb146007dd7b0e72/src/statechart/app.machine.ts#L60-L134)):

```diff
-        tags: 'levers enabled',
+        tags: ['levers enabled'],
```

```diff
-        always: 'Generating',
+        always: { target: 'Generating' },
```

```diff
-              'controls.play': 'Playing',
+              'controls.play': { target: 'Playing' },
```

```diff
-              'controls.stop': '#app.Idle',
+              'controls.stop': { target: '#app.Idle' },
```

```diff
-          'app.restart': '#app.Idle',
+          'app.restart': { target: '#app.Idle' },
```

The `tags` and `controls.stop` changes each appear twice.

## Why it changed

The [v6 announcement](https://stately.ai/blog/2026-11-05-xstate-v6-beta) says string transitions were removed "so that a transition always has one shape". With one shape, there is one form to read, write and search for. It is also easy to extend: the next lessons add `context` next to `target`.

## How it works

### The text inside `target` means the same as before

| Target        | Where it goes                                     |
| ------------- | ------------------------------------------------- |
| `'Playing'`   | A sibling: a state with the same parent           |
| `'.Seeking'`  | A child of the state that defines the transition  |
| `'#app.Idle'` | A state found from the machine's `id`, here `app` |

### A leftover string stops the machine from being created

v6 reports this error as soon as `createMachine` runs, before any event is sent:

```text
Transition for "GO" in state "a" is the string "b". Use { target: 'b' }.
The @xstate/codemod string-targets transform rewrites these.
```

TypeScript reports it too. `always: 'b'` fails in the same way.

### A leftover string tag is easier to miss

Tags are labels that code can check with `snapshot.hasTag('levers enabled')`. In v6, a string tag is only a type error:

```text
error TS2322: Type 'string' is not assignable to type 'string[]'.
```

**Beta:** when we ran a string tag on beta 13 anyway, it still worked. Don't rely on that. Use the array form that the types ask for.

### What stays the same

- `initial` is still a string, such as `initial: 'Idle'`. It names a starting state and isn't a transition.
- Players see no difference. v5 turns `'Playing'` into `{ target: 'Playing' }` internally, so both forms do the same thing.

## Questions and answers

### Was maze already using v6-friendly syntax in v5?

Partly. Many transitions were already objects, usually because they had a guard or an action too. Seven transitions were still bare strings, and two `tags` were strings. Those nine lines are the whole code change.

### Why do this while still on v5?

v5 accepts the new form, so this part could be merged and tested without v6. It also makes later pull requests smaller, because they don't mix this change with bigger ones.

### Do I need the object form when there is only a target?

Yes. `{ target: 'Playing' }` is the shortest object form. A function that returns `{ target: 'Playing' }` works too, but a plain object is simpler when there is nothing to decide.

### Is there a tool that does this?

Yes. The v6 error message points to the `string-targets` transform in `@xstate/codemod`, Stately's migration tool. With nine lines to change, maze did it by hand.

## Check yourself

<details>
<summary>Which of these must change for v6: <code>initial: 'Idle'</code>, <code>always: 'Generating'</code>, <code>tags: 'busy'</code>?</summary>

`always` and `tags`. `always: 'Generating'` is a transition, so it becomes `{ target: 'Generating' }`, and the machine can't be created until it does. `tags: 'busy'` becomes `['busy']` to satisfy the types. `initial` stays a string.

</details>

## Links

- [Migration guide: renamed members and identifiers](https://stately.ai/docs/xstate/v6/xstate-v5-to-v6#renamed-members-and-identifiers)
- [XState v6 beta announcement](https://stately.ai/blog/2026-11-05-xstate-v6-beta)

Tested on XState `6.0.0-beta.13` and `5.33.3`.

[All lessons](README.md) | Next: [Schemas](02-schemas.md)
