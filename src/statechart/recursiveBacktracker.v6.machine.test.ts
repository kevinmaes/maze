import { describe, expect, it } from 'vitest';
import { createActor } from 'xstate-v6';
import { createMaze } from '../maze/grid';
import { recursiveBacktrackerMachine } from './recursiveBacktracker.v6.machine';

const input = {
  maze: createMaze({ columns: 3, rows: 3 }),
  fps: 20,
  canPlay: true,
};

const start = () => createActor(recursiveBacktrackerMachine, { input }).start();

describe('recursiveBacktrackerMachine (XState v6)', () => {
  it('starts idle with its input in context', () => {
    const snapshot = start().getSnapshot();

    expect(snapshot.value).toBe('Generation Idle');
    expect(snapshot.context).toEqual({ ...input, generation: null });
  });

  it('starts generating on generation.start', () => {
    const actor = start();

    actor.send({ type: 'generation.start' });

    expect(actor.getSnapshot().value).toBe('Initializing');
  });

  it('rejects an undeclared event at compile time and ignores it at runtime', () => {
    const actor = start();

    // @ts-expect-error 'generation.begin' is not declared in schemas.events
    actor.send({ type: 'generation.begin' });

    expect(actor.getSnapshot().value).toBe('Generation Idle');
  });
});
