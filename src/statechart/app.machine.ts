import { createActorContext } from '@xstate/react';
import { assign, sendTo, setup } from 'xstate';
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

export type ControlEvent =
  | { type: 'controls.play' }
  | { type: 'controls.stop' }
  | { type: 'controls.pause' }
  | { type: 'controls.step.forward' }
  | { type: 'app.restart' };

export const appMachine =
  /** @xstate-layout N4IgpgJg5mDOIC5QEMAOqDEMB2YBOyALgJYD22AdKsgQLYWxiEDaADALqKiqmzEnkuIAB6IAtAE4ATAFYKADgDMAdgCMAFgnr1i1hMUyANCACe49fIBsFVZZk6Z8mTMXblMgL4fjaVBQCSEAA2YFh4xBAUxNgAVmAAxiwcQjx8AthCoghiyoqqFBIyrMqsUvIWZVLqxmbZipbKFNrqUqzqqspSqi7KXj7oFADiYLgEJNhQGBDkYFHYAG6kANazOPhEZNgAgkFQpOGEABa0ALLI8YfRYGycSCCp-JuZiCqNMiUGdupFWq414nYKFIpGopAZlJYNMpet4QL4hiN1uMoAFsI9kEFiAAvaKTeLkQh4UhBWBUILIEw3FK8R6CO5ZMSKKpAqwQz6qViWP6mcRg1gUXTub6qeoQlx9OEDYajDYTCgABXJJlxGHx2EJxNJ1AArowqXcHulnghVK0KCUrJZIapVPpLP9srIpAUmaxbaV5LYvhL4dKkbiFUqVWqNSSGIRSKh9dwaUb6eJFPJnaV6vo2kn3PIHWINPIKFbWI5Tcp1AXtD6pYixgH5chdZBVQSiWHUEro-dY094yaQebCxyyvJynZOtmDPzCpZikLivopBW-H7q3La-WII31c3SbAI1HkgbO3TQAylBRZ+plBIuZYJBDodnofmJKUZN0GjIJPJpAuETLkQq60YdcQy3cMwD8AAzfYAHcaAgdtDS7Y9EB0PNvgkT9vj0DpnGUMcigKGRISkSFE0caR1B-AARGYMHhPA4EIGgkluGM0iQkRxDtAonQsTRFDTVQHVLAUGlYUp9A-NpKIlbBSAgOAhF8al2KPTjskwniZCqcp9EE7MP3yeRC3qDRtPqMof0CEIVNpDJuzEKx+Q-XJyMsYztAkMcygFPIp3qfjv1hX0q1lKBbLjZDshcPMOXedw8nKJQ8J5aK2gFV9WDyTlPS0SwfyXMLUXRTEcQmCKOIZTR+Ti6EXFUJL6mzPkBWKexX1FOxFAK0L-0VClcQqtSGVNRQbChXI+VYYyQWalxzQwqRbwhYsSnnYLKz-GtAMgIb7Kiz4KHsdwMNZEEimqVKxDBOQXHseQTtfW1tOomY9uNFpGnEp6X1kS1FGE27unsLKJDfRMSy8LwgA */
  setup({
    types: {} as {
      context: {
        mazeId: string;
        generationParams: GenerationParams;
        maze: Maze;
        generationSessionId: number;
      };
      events:
        | ControlEvent
        | {
            type: 'generation.param.set';
            generationParam: { name: string; value: number };
          };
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
        entry: assign({
          generationSessionId: () => Date.now(),
          maze: ({ context: { generationParams } }) =>
            createMaze({
              columns: generationParams.gridColumns,
              rows: generationParams.gridRows,
            }),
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
          onDone: {
            // Keep the finished maze for drawing after the algorithm actor stops.
            actions: assign({ maze: ({ event }) => event.output }),
            target: 'Done',
          },
        },
        states: {
          Initializing: {
            tags: ['levers enabled'],
            on: {
              'controls.play': { target: 'Playing' },
            },
          },
          Playing: {
            entry: sendTo('generationAlgorithm', {
              type: 'generation.start',
            }),
            on: {
              'controls.pause': {
                actions: sendTo('generationAlgorithm', {
                  type: 'controls.pause',
                }),
                target: 'Paused',
              },
              'controls.stop': { target: '#app.Idle' },
            },
          },
          Paused: {
            on: {
              'controls.play': {
                actions: sendTo('generationAlgorithm', {
                  type: 'controls.play',
                }),
                target: 'Playing',
              },
              'controls.stop': { target: '#app.Idle' },
              'controls.step.forward': {
                actions: sendTo('generationAlgorithm', {
                  type: 'controls.step.forward',
                }),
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
      'generation.param.set': {
        actions: assign({
          generationParams: ({ context, event: { generationParam } }) => ({
            ...context.generationParams,
            [generationParam.name]: generationParam.value,
          }),
        }),
        target: '#app.Idle',
      },
    },
  });

export const AppMachineContext = createActorContext(appMachine);
