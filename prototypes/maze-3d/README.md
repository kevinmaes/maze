# 3D maze prototype

The recursive backtracker carving a cube instead of a flat grid. It is a sketch for ideas, not part of the app: nothing in `src/` imports it, and it is not built or deployed.

The thinking behind it, and what the real app would need, is in [design-specs/maze-3d.md](../../design-specs/maze-3d.md).

## Open it

Open either file in a browser. They work from disk and load nothing from the web.

| File                                                   | What it shows                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------ |
| [round-2-first-person.html](round-2-first-person.html) | The layered view and the view from the head, side by side. Start here    |
| [round-1-layers.html](round-1-layers.html)             | The layered view alone, with a second material (glass) and higher speeds |

## Controls

| Input             | Action                                                    |
| ----------------- | --------------------------------------------------------- |
| Space             | Play or pause. Clicking or tapping the maze does the same |
| Right arrow       | One step                                                  |
| Up and down arrow | Look at another layer. Play returns to the head           |
| R                 | Restart with a new maze                                   |
| E                 | Skip to the end, then spread or stack the layers          |
| S                 | Sound on or off. It starts off                            |
| Drag              | Tilt the layered view                                     |

Round 2 can also switch the camera (smooth, stills, pause), dead ends (turn around, back out) and the horizon (level, free roll).

Options in the address, for example `round-2-first-person.html?n=6&seed=5&ff=40&still`:

| Option         | Meaning                                                |
| -------------- | ------------------------------------------------------ |
| `n`            | Cells per side, 3 to 10                                |
| `seed`         | Which maze to carve                                    |
| `ff`           | Moves to skip at the start                             |
| `still`        | Don't start playing                                    |
| `view`         | `diamond`, `tilt` or `straight`                        |
| `mat`          | Round 1 only: `paper` or `glass`                       |
| `roll`, `back` | Round 2 only: `level` or `free`, and `walk` or `glide` |

## Rebuild it

```bash
bun prototypes/maze-3d/build.mjs
```

Use Bun 1.4.4 to reproduce the checked-in HTML. No dependencies are needed. It bundles each round and puts the script, styles and font into its HTML file. Commit the rebuilt files with the source.

To check types, run `bunx tsc -p prototypes/maze-3d` after `bun install`.

## What is in here

| Path                    | Purpose                                                 |
| ----------------------- | ------------------------------------------------------- |
| `src/maze/`             | The app's model with a third direction                  |
| `src/shared.ts`         | Math helpers, colors and materials for both rounds      |
| `src/round-1/main.ts`   | Round 1                                                 |
| `src/round-2/main.ts`   | Round 2: algorithm moves, clock, layered view, controls |
| `src/round-2/rig.ts`    | Camera math. It knows nothing about the algorithm       |
| `src/round-2/inside.ts` | First-person renderer in plain WebGL 2                  |

## Copied from the app

`src/maze/` here is a copy of the app's `src/maze/` at [`5015e19`](https://github.com/kevinmaes/maze/tree/5015e1911d6566154c95edffb426d68eca6fde14/src/maze).

| File                                 | Change                                                                                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `algorithms/recursiveBacktracker.ts` | None                                                                                                                                                                                                    |
| `algorithms/types.ts`                | None                                                                                                                                                                                                    |
| `types.ts`                           | Adds the directions `Up` and `Down`, `level` on a cell and `levels` on a maze                                                                                                                           |
| `grid.ts`                            | Adds `Up` and `Down` to the walls, offsets, opposites and edges, a level to the index math and the bounds check, and a `levels` option that defaults to 1. One level gives exactly the same mazes as 2D |

`Up` is one layer toward the viewer. `Down` is one layer away.

## Prototype shortcuts

- Each round is one long file with shared state at the top. Round 2 started as a copy of round 1, so their layered views are near duplicates.
- It uses plain TypeScript and the DOM. There is no React, XState or styled-components.
- There are no automated tests. A `window.maze` object is left in for driving it by hand.
- Biome formats the source but doesn't lint it, and `noUncheckedIndexedAccess` is off. Both settings are local to this folder.
- The repo's `tsconfig.json` and `knip.config.ts` skip this folder.
- Round 1 still says "Sound off" on its sound button, which confused people. Round 2 says "Turn sound on".
- Not tested on real phones, in Safari or with a screen reader.

## Licenses

- **Font:** Schibsted Grotesk, copyright 2023 The Schibsted-Grotesk Project Authors, under the [SIL Open Font License 1.1](font/OFL.txt). `font/schibsted-grotesk.woff2` is the Latin file from Google Fonts, unchanged. It is embedded in both HTML files.
- **Sound:** there are no sound files. Every note, knock and brush is made in the browser with Web Audio.
