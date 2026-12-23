import { describe, expect, it } from 'vitest';
import { createActor } from 'xstate-v6';
import { createMaze } from '../maze/grid';
import { countVisited } from '../test/fixtures';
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

  it('visits the start cell on generation.start', () => {
    const actor = start();

    actor.send({ type: 'generation.start' });

    const { value, context } = actor.getSnapshot();
    expect(value).toBe('Initializing');
    expect(countVisited(context.generation?.maze)).toBe(1);
    // The patch leaves the other keys alone, and the input maze is untouched.
    expect(context).toMatchObject(input);
  });

  it('sets canPlay on pause and play without losing progress', () => {
    const actor = start();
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
    expect(countVisited(playing.context.generation?.maze)).toBe(2);
  });

  it('visits one more cell per step', () => {
    const actor = start();
    actor.send({ type: 'generation.start' });

    actor.send({ type: 'controls.step.forward' });

    expect(actor.getSnapshot().value).toBe('Advancing');
    expect(countVisited(actor.getSnapshot().context.generation?.maze)).toBe(2);
  });

  it('leaves generation empty on a step before start', () => {
    const actor = start();

    actor.send({ type: 'controls.step.forward' });

    expect(actor.getSnapshot().context.generation).toBeNull();
  });

  it('rejects an undeclared event at compile time and ignores it at runtime', () => {
    const actor = start();

    // @ts-expect-error 'generation.begin' is not declared in schemas.events
    actor.send({ type: 'generation.begin' });

    expect(actor.getSnapshot().value).toBe('Generation Idle');
  });
});
