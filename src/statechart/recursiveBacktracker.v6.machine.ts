import { setup, types } from 'xstate-v6';
import {
  advance,
  backtrack,
  findNeighbors,
  isBackAtStart,
  isDeadEnd,
  type RecursiveBacktrackerState,
  recursiveBacktracker,
} from '../maze/algorithms/recursiveBacktracker';
import type { Maze } from '../maze/types';
import type { AlgorithmGenerationParams } from '../types';

export const recursiveBacktrackerMachine = setup({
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
  delays: {
    seekWait: ({ context: { fps } }) => 1000 / fps,
  },
}).createMachine({
  id: 'recursiveBacktracker',
  context: ({ input }) => ({
    generation: null,
    ...input,
  }),
  initial: 'Generation Idle',
  output: ({ context }) => context.generation?.maze ?? context.maze,
  on: {
    'controls.play': () => ({
      target: '.Seeking',
      context: { canPlay: true },
    }),
    'controls.pause': () => ({ context: { canPlay: false } }),
    'controls.step.forward': { target: '.Seeking' },
  },
  // Each entry applies one pure algorithm transition; nothing is mutated or drawn.
  states: {
    'Generation Idle': {
      on: {
        'generation.start': { target: 'Initializing' },
      },
    },
    Initializing: {
      entry: ({ context }) => ({
        context: {
          generation: recursiveBacktracker.init(context.maze, {
            now: Date.now(),
          }),
        },
      }),
      after: {
        seekWait: ({ context }) => {
          if (!context.canPlay) return;
          return { target: 'Seeking' };
        },
      },
    },
    Seeking: {
      entry: ({ context: { generation } }) => ({
        context: { generation: generation && findNeighbors(generation) },
      }),
      always: ({ context: { generation } }) => {
        if (generation && isDeadEnd(generation)) {
          return { target: 'Backtracking' };
        }
        return { target: 'Advancing' };
      },
    },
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
    Backtracking: {
      entry: ({ context: { generation } }) => ({
        context: { generation: generation && backtrack(generation) },
      }),
      always: ({ context: { generation } }) => {
        if (generation && isBackAtStart(generation)) {
          return { target: 'Finished' };
        }
        return { target: 'Seeking' };
      },
    },
    Finished: {
      type: 'final',
    },
  },
});
