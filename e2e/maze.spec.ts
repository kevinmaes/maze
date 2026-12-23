import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import {
  button,
  drawing,
  expectAnimating,
  expectDone,
  expectFrozen,
  expectHeld,
  expectPaused,
  expectPlaying,
  expectReadyToStart,
  finish,
  lever,
  measure,
  openSmallMaze,
  setLever,
  test,
} from './maze-fixtures';

test.describe('generation', () => {
  test('draws each tick and keeps the finished maze', async ({
    page,
    canvas,
  }) => {
    const unstarted = await drawing(page, canvas);

    await page.keyboard.press('Enter');
    await expectPlaying(page);
    await expectAnimating(page, canvas);
    const finished = await finish(page, canvas);

    expect(finished).not.toBe(unstarted);
    await expectFrozen(page, canvas);
    await expectDone(page);
    expect(await drawing(page, canvas)).toBe(finished);
  });

  test('repeats a maze only when the random seed repeats', async ({
    page,
    canvas,
  }) => {
    await page.keyboard.press('Enter');
    const first = await finish(page, canvas);

    // Without a reload the random sequence moves on.
    await page.keyboard.press('Enter');
    await expectReadyToStart(page);
    await page.keyboard.press('Enter');
    expect(await finish(page, canvas)).not.toBe(first);

    await openSmallMaze(page);
    await page.keyboard.press('Enter');
    expect(await finish(page, canvas)).toBe(first);
  });
});

test('pauses, steps one drawing at a time, and resumes', async ({
  page,
  canvas,
}) => {
  await page.keyboard.press('Enter');
  await expectAnimating(page, canvas);

  await page.keyboard.press('Space');
  await expectPaused(page);
  await expectHeld(page, canvas);

  for (let step = 0; step < 3; step++) {
    const before = await drawing(page, canvas);
    await page.keyboard.press('ArrowRight');
    expect(await drawing(page, canvas)).not.toBe(before);
    await expectHeld(page, canvas);
    await expectPaused(page);
  }

  await page.keyboard.press('Space');
  await expectPlaying(page);
  await expectAnimating(page, canvas);
  await finish(page, canvas);
});

test.describe('stop and second run', () => {
  for (const from of ['playing', 'paused'] as const) {
    test(`Escape while ${from} clears the maze, then a second run draws`, async ({
      page,
      canvas,
    }) => {
      const unstarted = await drawing(page, canvas);
      await page.keyboard.press('Enter');
      await expectAnimating(page, canvas);
      if (from === 'paused') {
        await page.keyboard.press('Space');
        await expectPaused(page);
      }

      await page.keyboard.press('Escape');
      await expectReadyToStart(page);
      expect(await drawing(page, canvas)).toBe(unstarted);
      await expectFrozen(page, canvas);

      await page.keyboard.press('Enter');
      await expectPlaying(page);
      // Only the new run's own ticks can change the canvas here.
      await expectAnimating(page, canvas);
      expect(await finish(page, canvas)).not.toBe(unstarted);
    });
  }

  test('ArrowLeft restarts a finished maze, then a second run draws', async ({
    page,
    canvas,
  }) => {
    const unstarted = await drawing(page, canvas);
    await page.keyboard.press('Enter');
    await finish(page, canvas);

    await page.keyboard.press('ArrowLeft');
    await expectReadyToStart(page);
    expect(await drawing(page, canvas)).toBe(unstarted);
    await expectFrozen(page, canvas);

    await page.keyboard.press('Enter');
    await expectPlaying(page);
    await expectAnimating(page, canvas);
    expect(await finish(page, canvas)).not.toBe(unstarted);
  });
});

test('runs every control by mouse', async ({ page, canvas }) => {
  const unstarted = await drawing(page, canvas);

  await button(page, 'Play').click();
  await expectPlaying(page);
  await expectAnimating(page, canvas);

  await button(page, 'Pause').click();
  await expectPaused(page);
  await expectHeld(page, canvas);

  const paused = await drawing(page, canvas);
  await button(page, 'Step forward').click();
  expect(await drawing(page, canvas)).not.toBe(paused);
  await expectHeld(page, canvas);

  await button(page, 'Play').click();
  await expectPlaying(page);
  await expectAnimating(page, canvas);

  await button(page, 'Stop').click();
  await expectReadyToStart(page);
  expect(await drawing(page, canvas)).toBe(unstarted);

  await button(page, 'Play').click();
  await finish(page, canvas);
  await button(page, 'Restart').click();
  await expectReadyToStart(page);
  expect(await drawing(page, canvas)).toBe(unstarted);
});

test('ignores step, stop and restart shortcuts before the start', async ({
  page,
  canvas,
}) => {
  const unstarted = await drawing(page, canvas);
  // The fixture leaves this slider focused, and arrow keys would change it.
  await lever(page, 'Grid Rows').blur();

  for (const key of ['ArrowRight', 'Escape', 'ArrowLeft']) {
    await page.keyboard.press(key);
    await expectReadyToStart(page);
    await expectFrozen(page, canvas);
    expect(await drawing(page, canvas)).toBe(unstarted);
  }
});

test.describe('levers', () => {
  async function expectLevers(page: Page, state: 'enabled' | 'disabled') {
    for (const name of [
      'FPS',
      'Cell Size',
      'Border Weight',
      'Grid Columns',
      'Grid Rows',
    ]) {
      await expect(lever(page, name)).toBeEnabled({
        enabled: state === 'enabled',
      });
    }
  }

  test('are enabled only before the start', async ({ page, canvas }) => {
    await expectLevers(page, 'enabled');

    await page.keyboard.press('Enter');
    await expectPlaying(page);
    await expectLevers(page, 'disabled');
    await page.keyboard.press('Space');
    await expectPaused(page);
    await expectLevers(page, 'disabled');

    await page.keyboard.press('Escape');
    await expectReadyToStart(page);
    await expectLevers(page, 'enabled');

    await page.keyboard.press('Enter');
    await finish(page, canvas);
    await expectLevers(page, 'disabled');

    await page.keyboard.press('Enter');
    await expectReadyToStart(page);
    await expectLevers(page, 'enabled');
  });

  test('resize and redraw the maze', async ({ page, canvas }) => {
    const unstarted = await drawing(page, canvas);

    async function expectMazeFills(size: {
      width: number;
      height: number;
      borderWeight: number;
    }) {
      const { width, height, margins, wallPixels } = await measure(canvas);
      expect({ width, height }).toEqual({
        width: size.width,
        height: size.height,
      });
      expect(wallPixels).toBeGreaterThan(0);
      // Redrawn at the new size: only half a border is left on each side.
      for (const margin of margins) {
        expect(margin).toBeLessThanOrEqual(size.borderWeight);
      }
    }

    // Canvas size is cells * cell size + a border on both sides.
    await expectMazeFills({ width: 104, height: 104, borderWeight: 2 });
    await setLever(page, 'Cell Size', 25);
    await expectMazeFills({ width: 129, height: 129, borderWeight: 2 });
    await setLever(page, 'Border Weight', 5);
    await expectMazeFills({ width: 135, height: 135, borderWeight: 5 });
    await setLever(page, 'Grid Columns', 10);
    await expectMazeFills({ width: 260, height: 135, borderWeight: 5 });
    await setLever(page, 'Grid Rows', 10);
    await expectMazeFills({ width: 260, height: 260, borderWeight: 5 });

    await setLever(page, 'Grid Columns', 5);
    await setLever(page, 'Grid Rows', 5);
    await setLever(page, 'Border Weight', 2);
    await setLever(page, 'Cell Size', 20);
    expect(await drawing(page, canvas)).toBe(unstarted);

    // The run after a lever change is drawn too.
    await page.keyboard.press('Enter');
    await expectAnimating(page, canvas);
  });

  test('FPS sets how far one second gets', async ({ page, canvas }) => {
    // Large enough that no speed here finishes within a second.
    await setLever(page, 'Grid Columns', 15);
    await setLever(page, 'Grid Rows', 15);
    const { wallPixels: closed } = await measure(canvas);

    async function openedInOneSecond(fps: number) {
      await setLever(page, 'FPS', fps);
      await page.keyboard.press('Enter');
      await expectPlaying(page);
      await page.clock.runFor(1_000);
      await drawing(page, canvas);
      const { wallPixels } = await measure(canvas);
      await page.keyboard.press('Escape');
      await expectReadyToStart(page);
      return closed - wallPixels;
    }

    const slow = await openedInOneSecond(10);
    const medium = await openedInOneSecond(20);
    const fast = await openedInOneSecond(40);

    // Each step is 2x the speed; 1.5x leaves room for pixels under the path.
    expect(slow).toBeGreaterThan(0);
    expect(medium).toBeGreaterThan(1.5 * slow);
    expect(fast).toBeGreaterThan(1.5 * medium);
  });
});

test('audio toggles work during a run without interrupting it', async ({
  page,
  canvas,
}) => {
  const mute = button(page, 'Mute/Unmute');
  // #1665: the volume label is not linked to its input yet.
  const volume = page.getByTestId('audio-volume');
  await expect(volume).toBeDisabled();
  await page.keyboard.press('Enter');
  await expectAnimating(page, canvas, 2);

  await mute.click();
  await expect(volume).toBeEnabled();
  await expectPlaying(page);
  await expectAnimating(page, canvas, 2);

  await button(page, 'Scale').click();
  await expect(button(page, 'Arpeggio')).toBeVisible();
  await expectPlaying(page);
  await expectAnimating(page, canvas, 2);

  await button(page, 'Arpeggio').click();
  await expect(button(page, 'Scale')).toBeVisible();
  await mute.click();
  await expect(volume).toBeDisabled();
  await expectPlaying(page);
  await expectAnimating(page, canvas, 2);

  // With an audio button focused, Space still pauses and does not toggle it.
  await page.keyboard.press('Space');
  await expectPaused(page);
  await expect(volume).toBeDisabled();
  await page.keyboard.press('Space');
  await expectPlaying(page);
  await finish(page, canvas);
});
