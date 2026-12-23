import { afterEach, describe, expect, it, vi } from 'vitest';
import { createActor, SimulatedClock } from 'xstate-v6';
import { countVisited } from '../test/fixtures';
import { appMachine } from './app.v6.machine';

type ControlType =
  | 'controls.play'
  | 'controls.pause'
  | 'controls.stop'
  | 'controls.step.forward';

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
    // Even an event the child ignores would notify its subscribers.
    const expectNothingSent = (ask: () => void) => {
      const before = child()?.getSnapshot();
      const notified = vi.fn();
      const subscription = child()?.subscribe(notified);

      ask();

      expect(notified).not.toHaveBeenCalled();
      expect(child()?.getSnapshot()).toBe(before);
      subscription?.unsubscribe();
    };
    const can = (type: ControlType) => actor.getSnapshot().can({ type });

    expectNothingSent(() => {
      expect(can('controls.play')).toBe(true);
      expect(can('controls.pause')).toBe(false);
    });

    actor.send({ type: 'controls.play' });
    expectNothingSent(() => {
      expect(can('controls.pause')).toBe(true);
      expect(can('controls.stop')).toBe(true);
      expect(can('controls.play')).toBe(false);
    });

    actor.send({ type: 'controls.pause' });
    expectNothingSent(() => {
      expect(can('controls.play')).toBe(true);
      expect(can('controls.step.forward')).toBe(true);
      expect(can('controls.stop')).toBe(true);
      expect(can('controls.pause')).toBe(false);
    });

    actor.stop();
  });

  it('completes generation and restarts from Done', () => {
    const { actor, clock, child, visitedCount } = start();
    actor.send({
      type: 'generation.param.set',
      generationParam: { name: 'gridColumns', value: 5 },
    });
    actor.send({ type: 'controls.play' });
    const finished = child();
    // Every update until the maze is complete, as the canvas would see it.
    const updates: { value: unknown; visited: number; hasChild: boolean }[] =
      [];
    actor.subscribe(({ value, context, children }) =>
      updates.push({
        value,
        visited: countVisited(context.maze),
        hasChild: children.generationAlgorithm !== undefined,
      })
    );

    // Each tick visits one new cell, so 75 cells need fewer than 100 ticks.
    for (
      let tick = 0;
      tick < 100 && !actor.getSnapshot().matches('Done');
      tick++
    )
      clock.increment(50);

    expect(actor.getSnapshot().value).toBe('Done');
    const { maze } = actor.getSnapshot().context;
    expect(maze.cells).toHaveLength(5 * 15);
    expect(maze.cells.every((cell) => cell.visited)).toBe(true);
    expect(actor.getSnapshot().hasTag('levers enabled')).toBe(false);
    // The finished maze is saved in the same update that removes the child.
    expect(updates).toEqual([{ value: 'Done', visited: 75, hasChild: false }]);

    expect(actor.getSnapshot().can({ type: 'app.restart' })).toBe(true);
    actor.send({ type: 'app.restart' });

    expect(actor.getSnapshot().value).toEqual({ Generating: 'Initializing' });
    expect(countVisited(actor.getSnapshot().context.maze)).toBe(0);
    expect(actor.getSnapshot().hasTag('levers enabled')).toBe(true);
    expect(child()).not.toBe(finished);
    expect(child()?.id).toBe(finished?.id);

    actor.send({ type: 'controls.play' });
    clock.increment(50);
    expect(visitedCount()).toBe(2);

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
