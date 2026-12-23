import { afterEach, describe, expect, it, vi } from 'vitest';
import { createActor, SimulatedClock } from 'xstate-v6';
import { countVisited } from '../test/fixtures';
import { appMachine } from './app.v6.machine';

// At the default 20 fps, one tick is 50 ms.
function start() {
  const clock = new SimulatedClock();
  const actor = createActor(appMachine, { clock }).start();
  const child = () => actor.getSnapshot().children.generationAlgorithm;
  const visitedCount = () =>
    countVisited(child()?.getSnapshot().context.generation?.maze);
  return { actor, clock, child, visitedCount };
}

describe('appMachine (XState v6)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a maze, plays, pauses, steps, and stops', () => {
    const { actor, clock, child, visitedCount } = start();

    // Idle builds the maze from generationParams and moves straight on.
    expect(actor.getSnapshot().value).toEqual({ Generating: 'Initializing' });
    expect(actor.getSnapshot().hasTag('levers enabled')).toBe(true);
    expect(actor.getSnapshot().context.maze).toMatchObject({
      columns: 15,
      rows: 15,
    });
    expect(visitedCount()).toBe(0);

    actor.send({ type: 'controls.play' });
    expect(actor.getSnapshot().value).toEqual({ Generating: 'Playing' });
    expect(actor.getSnapshot().hasTag('levers enabled')).toBe(false);
    actor.send({ type: 'controls.pause' });
    expect(actor.getSnapshot().value).toEqual({ Generating: 'Paused' });
    expect(actor.getSnapshot().hasTag('levers enabled')).toBe(false);
    clock.increment(500);
    expect(visitedCount()).toBe(1);

    actor.send({ type: 'controls.step.forward' });
    expect(actor.getSnapshot().value).toEqual({ Generating: 'Paused' });
    expect(visitedCount()).toBe(2);
    clock.increment(500);
    expect(visitedCount()).toBe(2);

    const stopped = child();
    actor.send({ type: 'controls.stop' });
    expect(actor.getSnapshot().value).toEqual({ Generating: 'Initializing' });
    expect(actor.getSnapshot().hasTag('levers enabled')).toBe(true);
    clock.increment(500);
    expect(countVisited(stopped?.getSnapshot().context.generation?.maze)).toBe(
      2
    );
    expect(visitedCount()).toBe(0);
    expect(countVisited(actor.getSnapshot().context.maze)).toBe(0);

    actor.stop();
  });

  it('plays again after stop with a new child under the same id', () => {
    const { actor, clock, child, visitedCount } = start();
    actor.send({ type: 'controls.play' });
    clock.increment(50);
    const first = child();

    actor.send({ type: 'controls.stop' });
    actor.send({ type: 'controls.play' });
    clock.increment(50);

    expect(actor.getSnapshot().status).toBe('active');
    expect(first?.getSnapshot().status).toBe('stopped');
    expect(child()).not.toBe(first);
    expect(child()?.id).toBe(first?.id);
    expect(visitedCount()).toBe(2);

    actor.stop();
  });

  it('resumes without starting the child again', () => {
    // v6 warns in development when a child gets an event it doesn't handle.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { actor, clock, child, visitedCount } = start();
    actor.send({ type: 'controls.play' });
    clock.increment(50);
    actor.send({ type: 'controls.pause' });
    const paused = child();

    actor.send({ type: 'controls.play' });

    expect(actor.getSnapshot().value).toEqual({ Generating: 'Playing' });
    expect(child()).toBe(paused);
    expect(visitedCount()).toBe(3);
    expect(warn).not.toHaveBeenCalled();

    actor.stop();
  });

  it('sends nothing to the child when asked what it can do', () => {
    const { actor, child } = start();
    actor.send({ type: 'controls.play' });
    actor.send({ type: 'controls.pause' });
    const app = actor.getSnapshot();
    const before = child()?.getSnapshot();

    expect(app.can({ type: 'controls.play' })).toBe(true);
    expect(app.can({ type: 'controls.step.forward' })).toBe(true);
    expect(app.can({ type: 'controls.stop' })).toBe(true);
    expect(app.can({ type: 'controls.pause' })).toBe(false);

    expect(child()?.getSnapshot()).toBe(before);

    actor.stop();
  });

  it('updates a generation parameter and starts over with a new maze', () => {
    const { actor, child } = start();
    const params = actor.getSnapshot().context.generationParams;
    actor.send({ type: 'controls.play' });
    const playing = child();

    actor.send({
      type: 'generation.param.set',
      generationParam: { name: 'fps', value: 200 },
    });

    expect(actor.getSnapshot().value).toEqual({ Generating: 'Initializing' });
    expect(actor.getSnapshot().context.generationParams).toEqual({
      ...params,
      fps: 200,
    });
    expect(actor.getSnapshot().hasTag('levers enabled')).toBe(true);
    expect(playing?.getSnapshot().status).toBe('stopped');
    expect(child()?.getSnapshot().context.fps).toBe(200);

    actor.send({
      type: 'generation.param.set',
      generationParam: { name: 'gridRows', value: 5 },
    });
    expect(actor.getSnapshot().context.maze).toMatchObject({
      columns: 15,
      rows: 5,
    });
    expect(child()?.getSnapshot().context.maze).toBe(
      actor.getSnapshot().context.maze
    );

    actor.stop();
  });
});
