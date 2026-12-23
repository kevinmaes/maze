import { createActorContext } from '@xstate/react';
import { type ActorRefFrom, type EventFrom, setup, types } from 'xstate';
import { createMaze } from '../maze/grid';
import type { Maze } from '../maze/types';
import type { GenerationParams } from '../types';
import { recursiveBacktrackerMachine } from './recursiveBacktracker.machine';

const FPS_DEFAULT = 20;
const BORDER_WEIGHT_DEFAULT = 2;
const GRID_SIZE_DEFAULT = 15;

const CellSize = {
  DEFAULT: 20,
  MIN: 10,
  MAX: 25,
};

export const appMachine = setup({
  schemas: {
    context: types<{
      mazeId: string;
      generationParams: GenerationParams;
      maze: Maze;
      generationSessionId: number;
    }>(),
    events: {
      'controls.play': types<void>(),
      'controls.stop': types<void>(),
      'controls.pause': types<void>(),
      'controls.step.forward': types<void>(),
      'app.restart': types<void>(),
      'generation.param.set': types<{
        generationParam: { name: string; value: number };
      }>(),
    },
    children: {
      generationAlgorithm:
        types<ActorRefFrom<typeof recursiveBacktrackerMachine>>(),
    },
  },
  actors: {
    generationAlgorithm: recursiveBacktrackerMachine,
  },
}).createMachine({
  context: {
    mazeId: '',
    generationParams: {
      borderWeight: BORDER_WEIGHT_DEFAULT,
      cellSize: CellSize.DEFAULT,
      fps: FPS_DEFAULT,
      gridColumns: GRID_SIZE_DEFAULT,
      gridRows: GRID_SIZE_DEFAULT,
    },
    maze: createMaze({ columns: GRID_SIZE_DEFAULT, rows: GRID_SIZE_DEFAULT }),
    generationSessionId: Date.now(),
  },
  id: 'app',
  initial: 'Idle',
  states: {
    Idle: {
      tags: ['levers enabled'],
      entry: ({ context: { generationParams } }) => ({
        context: {
          generationSessionId: Date.now(),
          maze: createMaze({
            columns: generationParams.gridColumns,
            rows: generationParams.gridRows,
          }),
        },
      }),
      // A fresh maze is ready immediately, so wait for play in Initializing.
      always: { target: 'Generating' },
    },
    Generating: {
      initial: 'Initializing',
      invoke: {
        id: 'generationAlgorithm',
        src: 'generationAlgorithm',
        input: ({ context }) => ({
          canPlay: true,
          fps: context.generationParams.fps,
          maze: context.maze,
        }),
        // Keep the finished maze for drawing after the algorithm actor stops.
        onDone: ({ event }) => ({
          target: 'Done',
          context: { maze: event.output },
        }),
      },
      states: {
        Initializing: {
          tags: ['levers enabled'],
          on: {
            // Sent here, so resuming doesn't start it again.
            'controls.play': ({ children }, enq) => {
              enq.sendTo(children.generationAlgorithm, {
                type: 'generation.start',
              });
              return { target: 'Playing' };
            },
          },
        },
        Playing: {
          on: {
            'controls.pause': ({ children }, enq) => {
              enq.sendTo(children.generationAlgorithm, {
                type: 'controls.pause',
              });
              return { target: 'Paused' };
            },
            'controls.stop': { target: '#app.Idle' },
          },
        },
        Paused: {
          on: {
            'controls.play': ({ children }, enq) => {
              enq.sendTo(children.generationAlgorithm, {
                type: 'controls.play',
              });
              return { target: 'Playing' };
            },
            'controls.stop': { target: '#app.Idle' },
            'controls.step.forward': ({ children }, enq) => {
              enq.sendTo(children.generationAlgorithm, {
                type: 'controls.step.forward',
              });
            },
          },
        },
      },
    },
    Done: {
      on: {
        'app.restart': { target: '#app.Idle' },
      },
    },
  },
  on: {
    'generation.param.set': ({ context, event: { generationParam } }) => ({
      target: '#app.Idle',
      context: {
        generationParams: {
          ...context.generationParams,
          [generationParam.name]: generationParam.value,
        },
      },
    }),
  },
});

export type ControlEvent = Exclude<
  EventFrom<typeof appMachine>,
  { type: 'generation.param.set' }
>;

export const AppMachineContext = createActorContext(appMachine);
