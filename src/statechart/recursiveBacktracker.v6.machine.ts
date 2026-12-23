import { setup, types } from 'xstate-v6';
import type { RecursiveBacktrackerState } from '../maze/algorithms/recursiveBacktracker';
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
}).createMachine({
  id: 'recursiveBacktracker',
  context: ({ input }) => ({
    generation: null,
    ...input,
  }),
  initial: 'Generation Idle',
  states: {
    'Generation Idle': {
      on: {
        'generation.start': { target: 'Initializing' },
      },
    },
    Initializing: {},
  },
});
