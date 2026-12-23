# 3D maze

A 3D version of the maze that you can follow without getting lost. Two prototype rounds exist and run in the browser: see [prototypes/maze-3d](../prototypes/maze-3d/README.md). Nothing here is in the app yet.

_Status: idea, December 2026. Code links and measurements are from that time._

## The idea

- **A solid cube.** The algorithm breaks down walls between the cells of a cube, just as it does in the flat maze. The third direction is depth: toward you or away from you.
- **Layers that land and lift off.** You only see a cross-section of the layer being worked on. When the head moves toward you, a new layer lands on top with only that one cell broken out. When it moves away, the layer lifts off again. A layer that was already carved comes back with its earlier openings.
- **A first-person view beside it.** The same run, seen from the head of the algorithm. The camera turns left and right, looks up and down, and always looks forward. Seeing both at once shows how they fit together.

![A layer landing, top row, and lifting off, bottom row](maze-3d/landing-and-lifting-off.webp)

![The layered view and the view from the head at the same moment](maze-3d/both-views.webp)

## Decisions so far

| Question                  | Choice                                       | Why                                                                                                                                                 |
| ------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Outside view              | Diamond, turned 45 degrees                   | It shows the thickness of the stack. Each screen column is one note, and a cell keeps its column on every layer                                     |
| Material                  | Cut paper                                    | Each layer has its own color, cool at the back and warm at the front, so a new layer is obvious                                                     |
| Openings between layers   | Round hole for away, square frame for toward | They differ by shape, not only by color. A cell can have both                                                                                       |
| Which way is up inside    | Level horizon                                | The camera moves like a person's head: turn, look up, look down. With natural roll, 73% of moves within a layer had a tilted or upside-down horizon |
| Dead ends                 | Turn around and walk back                    | The path ahead shows the way. Backing out spent 47% of the travel time moving backward without seeing where it goes                                 |
| Pace                      | About one new cell a second                  | Slow enough to follow both views, turn included. Walking back is a little faster, and its corners are rounded off                                   |
| Keeping the views in step | One clock and one position                   | Both views read the same values, so they can't drift apart. The layer lands outside as the camera passes through the opening inside                 |
| Sound                     | One octave per layer, off until clicked      | A landing layer is a low knock and a lifted one is a soft brush. Full octaves fit up to 5 layers                                                    |
| Ending                    | Layers spread out side by side               | The whole route is visible, with matching numbers where it changes layers at small sizes                                                            |
| Reduced motion            | Still views only                             | The camera cuts instead of moving, and nothing plays by itself                                                                                      |

![Going toward the viewer: a layer lands outside, and the frame opens inside](maze-3d/toward-the-viewer.webp)

![Finished: the layers spread out with the route drawn across them](maze-3d/finished.webp)

### Tried and dropped

- **Playground look.** The first question was about a structure that kids climb around in, with tubes, ladders and slides. It was dropped early, because it felt tubular and childish. Breaking down walls in a solid cube stays closer to the maze.
- **Straight-on view.** The weakest of the three: a landing layer looks like a double exposure. It is still a switch in the prototype, next to a tilted view that came a close second.
- **Glass.** It shows more depth, but the layers share one color, so a change of layer is less obvious. It is still a switch in round 1.
- **More see-through layers.** The backing sheets are 86% opaque in paper. At 75%, the walls lost too much contrast against what lies behind them.
- **Free roll and backing out.** Both are switches in round 2, off by default.
- **Three.js.** It would add about 136 KB gzipped. The first-person view and its camera are about 5 KB in plain WebGL.

## What the real app would need

The best fit is a mode in this app, not a separate one, because it can share the model, the machines and most controls.

### Model: a small change

One model can handle both. With one level, 500 of 500 seeded mazes matched the 2D code exactly.

- The algorithm needs no change: [`recursiveBacktracker.ts`][algorithm].
- `Direction` gets `Up` and `Down`: [`types.ts`][direction].
- `grid.ts` gets a level in the [index][index], [offsets][offsets], [opposites][opposites], [edges][edges] and [bounds check][bounds].
- In a trial copy, 145 of 150 tests passed. The other 5 list the four directions exactly and need updating, as does one type in a test.

### State machines: almost nothing

- The app machine needs a levels setting to pass to [`createMaze`][create].
- Backtracking has to be visible here, but [`Backtracking`][backtracking] runs back to the last open cell in one tick. It needs its own timer.

### New parts

- **Stack renderer.** [`drawMaze`][draw-maze] can already draw one layer unchanged, so the flat maze could keep it. It has no marks for openings, and it clears the whole canvas on each call.
- **First-person renderer** and its camera, if both views are wanted.
- **Controls** for levels, view and layer picking.
- **Sound with depth.** [`Audio.tsx`][audio] only looks at column and row, and plays one sample at different speeds. That won't stretch well over several octaves.

### Size limits

| Cells per side | Cells       | Verdict                                                                     |
| -------------- | ----------- | --------------------------------------------------------------------------- |
| 3 to 5         | 27 to 125   | Best. You can follow the whole route                                        |
| 6 to 8         | 216 to 512  | Fine to watch. At 8, a typical route is 287 cells, too long to keep in mind |
| 9 to 10        | 729 to 1000 | The ceiling. Layers get small, and round 1 dropped frames at 10             |

For comparison, 25 × 25 in the flat maze is 625 cells. Round 2 held 60 frames a second with both views at 4, 6 and 8 per side, in Chrome on an M5 Pro.

### Rough effort

Working time for a coding agent, without review, CI or design decisions:

| Task                                     | Time    |
| ---------------------------------------- | ------- |
| Third direction in the model, with tests | ~2 min  |
| Levels setting and visible backtracking  | ~3 min  |
| Stack renderer                           | ~8 min  |
| Controls, layer picker and keyboard      | ~4 min  |
| Sound with depth                         | ~3 min  |
| First-person view and camera             | ~10 min |

## Open questions

1. **Climbing through it yourself.** There is exactly one route between any two cells, so it is still a maze to solve. Arrow keys could move, with two more keys for toward and away. The camera in round 2 is already separate from the algorithm, so a person could drive it. Racing back to the start is another option.
2. **Combining it with the thread redesign.** That separate idea is a hand-sewn look where a thread runs through the maze and winds back at dead ends. The diamond view already fits it. Does the thread replace the yellow path, and how does it pass through an opening between layers?
3. **Where viewers get lost.**
   - Right after a shaft, when the camera can look down and turn at once. The view cone on the head helps most here.
   - In plain corners, where two walls of one color look alike and there is no landmark until the wall opens.
   - On long walks back.
   - Above 6 cells a second, where the inside view shows stills and can be up to a third of a second behind.
4. **Is the pace comfortable?** It was tuned from stills and measured turn speeds. The fastest turns reach about 370 degrees a second, on the way back.
5. **Contrast in the darkest spots.** Walls and marks mostly meet their targets, but contrast drops in the shadow beside a paper wall, and where a dark hole rim crosses a dark wall behind it.
6. **Still untested:** real phones, Safari, screen readers, and the sound by ear.

[algorithm]: https://github.com/kevinmaes/maze/blob/94e9c150a5b552b8806f17de4cba987bb57b5f80/src/maze/algorithms/recursiveBacktracker.ts
[direction]: https://github.com/kevinmaes/maze/blob/94e9c150a5b552b8806f17de4cba987bb57b5f80/src/maze/types.ts#L1
[index]: https://github.com/kevinmaes/maze/blob/94e9c150a5b552b8806f17de4cba987bb57b5f80/src/maze/grid.ts#L13-L23
[offsets]: https://github.com/kevinmaes/maze/blob/94e9c150a5b552b8806f17de4cba987bb57b5f80/src/maze/grid.ts#L33-L38
[opposites]: https://github.com/kevinmaes/maze/blob/94e9c150a5b552b8806f17de4cba987bb57b5f80/src/maze/grid.ts#L40-L45
[edges]: https://github.com/kevinmaes/maze/blob/94e9c150a5b552b8806f17de4cba987bb57b5f80/src/maze/grid.ts#L78-L83
[bounds]: https://github.com/kevinmaes/maze/blob/94e9c150a5b552b8806f17de4cba987bb57b5f80/src/maze/grid.ts#L108-L122
[create]: https://github.com/kevinmaes/maze/blob/94e9c150a5b552b8806f17de4cba987bb57b5f80/src/statechart/app.machine.ts#L65-L69
[backtracking]: https://github.com/kevinmaes/maze/blob/94e9c150a5b552b8806f17de4cba987bb57b5f80/src/statechart/recursiveBacktracker.machine.ts#L114-L120
[draw-maze]: https://github.com/kevinmaes/maze/blob/94e9c150a5b552b8806f17de4cba987bb57b5f80/src/render/canvasRenderer.ts#L32-L48
[audio]: https://github.com/kevinmaes/maze/blob/94e9c150a5b552b8806f17de4cba987bb57b5f80/src/components/Audio/Audio.tsx#L91-L112
