import { describe, expect, it, vi } from 'vitest';
import { createActor, SimulatedClock } from 'xstate-v6';
import { createMaze } from '../maze/grid';
import { countVisited } from '../test/fixtures';
import { recursiveBacktrackerMachine } from './recursiveBacktracker.v6.machine';

const input = {
  maze: createMaze({ columns: 3, rows: 3 }),
  fps: 20,
  canPlay: true,
};

// At 20 fps, one tick is 50 ms.
function start() {
  const clock = new SimulatedClock();
  const actor = createActor(recursiveBacktrackerMachine, {
    clock,
    input,
  }).start();
  const visitedCount = () =>
    countVisited(actor.getSnapshot().context.generation?.maze);
  return { actor, clock, visitedCount };
}

describe('recursiveBacktrackerMachine (XState v6)', () => {
  it('starts idle with its input in context', () => {
    const snapshot = start().actor.getSnapshot();

    expect(snapshot.value).toBe('Generation Idle');
    expect(snapshot.context).toEqual({ ...input, generation: null });
  });

  it('visits the start cell on generation.start', () => {
    const { actor, visitedCount } = start();

    actor.send({ type: 'generation.start' });

    const { value, context } = actor.getSnapshot();
    expect(value).toBe('Initializing');
    expect(visitedCount()).toBe(1);
    // The patch leaves the other keys alone, and the input maze is untouched.
    expect(context).toMatchObject(input);
  });

  it('sets canPlay on pause and play without losing progress', () => {
    const { actor, visitedCount } = start();
    actor.send({ type: 'generation.start' });
    const { generation } = actor.getSnapshot().context;

    actor.send({ type: 'controls.pause' });

    const paused = actor.getSnapshot();
    expect(paused.value).toBe('Initializing');
    expect(paused.context.canPlay).toBe(false);
    expect(paused.context.generation).toBe(generation);

    actor.send({ type: 'controls.play' });

    const playing = actor.getSnapshot();
    expect(playing.value).toBe('Advancing');
    expect(playing.context.canPlay).toBe(true);
    expect(visitedCount()).toBe(2);
  });

  it('visits one cell per tick and rests in Advancing between ticks', () => {
    const { actor, clock, visitedCount } = start();
    actor.send({ type: 'generation.start' });

    clock.increment(49);
    expect(visitedCount()).toBe(1);

    clock.increment(1);
    expect(visitedCount()).toBe(2);
    expect(actor.getSnapshot().value).toBe('Advancing');

    clock.increment(50);
    expect(visitedCount()).toBe(3);
    expect(actor.getSnapshot().value).toBe('Advancing');
  });

  it('holds progress while paused and advances exactly one cell per step', () => {
    const { actor, clock, visitedCount } = start();
    actor.send({ type: 'generation.start' });
    actor.send({ type: 'controls.pause' });
    const paused = actor.getSnapshot().context.generation;

    clock.increment(500);
    expect(visitedCount()).toBe(1);
    expect(actor.getSnapshot().context.generation).toBe(paused);

    actor.send({ type: 'controls.step.forward' });
    expect(visitedCount()).toBe(2);
    clock.increment(500);
    expect(visitedCount()).toBe(2);

    actor.send({ type: 'controls.play' });
    expect(visitedCount()).toBe(3);
    clock.increment(50);
    expect(visitedCount()).toBe(4);
  });

  it('finishes a 3x3 maze and outputs it with every cell visited', () => {
    const { actor, clock, visitedCount } = start();
    actor.send({ type: 'generation.start' });

    // Whatever the path, each tick visits one new cell, backtracking first if needed.
    for (let visited = 2; visited <= 9; visited++) {
      clock.increment(50);
      expect(visitedCount()).toBe(visited);
    }
    expect(actor.getSnapshot().status).toBe('active');

    // The next tick has nowhere left to go, so it unwinds the whole path.
    clock.increment(50);

    const { value, status, output, context } = actor.getSnapshot();
    expect(value).toBe('Finished');
    expect(status).toBe('done');
    expect(output).toBe(context.generation?.maze);
    expect(output?.cells.every((cell) => cell.visited)).toBe(true);
    expect(output?.cells.every((cell) => cell.backtracked)).toBe(true);
    expect(context.generation?.cursorIndex).toBeNull();
    // The input maze is never mutated.
    expect(countVisited(context.maze)).toBe(0);
  });

  it('models each algorithm phase as a state', () => {
    // 3x1 maze starting in the middle; Math.random 0 always picks the first neighbor.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const clock = new SimulatedClock();
    const phases: unknown[] = [];
    const actor = createActor(recursiveBacktrackerMachine, {
      clock,
      input: {
        ...input,
        maze: createMaze({ columns: 3, rows: 1, startIndex: 1 }),
      },
      inspect: (event) => {
        if (event.type !== '@xstate.transition') return;
        for (const { target } of event.microsteps) {
          phases.push(target?.[0]?.key);
        }
      },
    }).start();

    try {
      actor.send({ type: 'generation.start' });
      for (let tick = 0; tick < 3; tick++) clock.increment(50);

      expect(actor.getSnapshot().status).toBe('done');
      expect(phases).toEqual([
        'Initializing',
        // Tick 1: 1 → 2 (Right).
        'Seeking',
        'Advancing',
        // Tick 2: 2 is a dead end; back to 1, then 1 → 0.
        'Seeking',
        'Backtracking',
        'Seeking',
        'Advancing',
        // Tick 3: 0 and 1 are dead ends; back at the start.
        'Seeking',
        'Backtracking',
        'Seeking',
        'Backtracking',
        'Finished',
      ]);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('keeps its context serializable', () => {
    const { actor, clock } = start();
    actor.send({ type: 'generation.start' });

    clock.increment(200);

    const { context } = actor.getSnapshot();
    expect(JSON.parse(JSON.stringify(context))).toEqual(context);
  });

  it('leaves generation empty on a step before start', () => {
    const { actor } = start();

    actor.send({ type: 'controls.step.forward' });

    expect(actor.getSnapshot().context.generation).toBeNull();
  });

  it('rejects an undeclared event at compile time and ignores it at runtime', () => {
    const { actor } = start();

    // @ts-expect-error 'generation.begin' is not declared in schemas.events
    actor.send({ type: 'generation.begin' });

    expect(actor.getSnapshot().value).toBe('Generation Idle');
  });
});
