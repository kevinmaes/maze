import {
  test as base,
  expect,
  type Locator,
  type Page,
} from '@playwright/test';

/** Longer than one animation frame, so a pending canvas draw is flushed. */
const FRAME_MS = 20;
/** One new cell per tick at the 10 FPS set by the `canvas` fixture. */
const TICK_MS = 100;
/** A 5x5 maze needs at most 25 ticks. */
const FULL_RUN_MS = 30 * TICK_MS;

interface MazeFixtures {
  /** Fails the test on any uncaught page error, including ones thrown by timers. */
  failOnPageErrors: undefined;
  /** The canvas of a small, slow, seeded maze that is waiting for the start. */
  canvas: Locator;
}

export const test = base.extend<MazeFixtures>({
  failOnPageErrors: [
    async ({ page }, use) => {
      const errors: Error[] = [];
      page.on('pageerror', (error) => errors.push(error));
      await use(undefined);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
  canvas: async ({ page }, use) => {
    // Time only moves through page.clock, so every tick is explicit. The clock
    // runs until it is paused, so pausing at the install time itself can fail.
    await page.clock.install({ time: new Date('2026-10-26T12:00:00Z') });
    await page.clock.pauseAt(new Date('2026-10-26T12:01:00Z'));
    await page.addInitScript(seedRandom);
    await openSmallMaze(page);
    await use(page.locator('canvas'));
    // Flush errors that were deferred to a timer.
    await page.clock.runFor(FRAME_MS);
  },
});

/** Runs in the page before the app, again on each reload (mulberry32). */
function seedRandom() {
  let seed = 1709;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export async function openSmallMaze(page: Page) {
  await page.goto('/');
  await setLever(page, 'FPS', 10);
  await setLever(page, 'Grid Columns', 5);
  await setLever(page, 'Grid Rows', 5);
  await expectReadyToStart(page);
}

export function lever(page: Page, name: string) {
  return page.getByRole('slider', { name });
}

export async function setLever(page: Page, name: string, value: number) {
  await lever(page, name).fill(String(value));
  await expect(lever(page, `${name} (${value})`)).toHaveValue(String(value));
  await page.clock.runFor(FRAME_MS);
}

export function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

export async function expectReadyToStart(page: Page) {
  await expect(page.getByText('Press ENTER to start')).toBeVisible();
  await expect(button(page, 'Play')).toBeEnabled();
  await expect(button(page, 'Stop')).toBeDisabled();
  await expect(button(page, 'Step forward')).toBeDisabled();
}

export async function expectPlaying(page: Page) {
  await expect(button(page, 'Pause')).toBeEnabled();
  await expect(button(page, 'Stop')).toBeEnabled();
  await expect(button(page, 'Step forward')).toBeDisabled();
}

export async function expectPaused(page: Page) {
  await expect(button(page, 'Play')).toBeEnabled();
  await expect(button(page, 'Stop')).toBeEnabled();
  await expect(button(page, 'Step forward')).toBeEnabled();
}

export async function expectDone(page: Page) {
  await expect(button(page, 'Restart')).toBeEnabled();
  await expect(button(page, 'Play')).toBeDisabled();
  await expect(button(page, 'Step forward')).toBeDisabled();
}

/** Flushes a pending draw, then returns the canvas pixels as a data URL. */
export async function drawing(page: Page, canvas: Locator) {
  await page.clock.runFor(FRAME_MS);
  return canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
}

/** Asserts that nothing is drawn, however far the clock moves. */
export async function expectFrozen(page: Page, canvas: Locator) {
  const before = await drawing(page, canvas);
  await page.clock.runFor(FULL_RUN_MS);
  expect(await drawing(page, canvas)).toBe(before);
}

/**
 * Asserts that a paused maze stays where it is. The tick pending at the time of
 * the pause may still redraw once, which fades the path but moves nothing.
 */
export async function expectHeld(page: Page, canvas: Locator) {
  await drawing(page, canvas);
  const { cursor } = await measure(canvas);
  expect(cursor).not.toBeNull();
  await page.clock.runFor(TICK_MS);
  await expectFrozen(page, canvas);
  expect((await measure(canvas)).cursor).toEqual(cursor);
}

/** Asserts that each of the next ticks draws something new. */
export async function expectAnimating(page: Page, canvas: Locator, ticks = 4) {
  const frames = [await drawing(page, canvas)];
  for (let tick = 0; tick < ticks; tick++) {
    await page.clock.runFor(TICK_MS);
    frames.push(await drawing(page, canvas));
  }
  expect(new Set(frames).size).toBe(ticks + 1);
}

/** Plays a started 5x5 maze to the end and returns the finished drawing. */
export async function finish(page: Page, canvas: Locator) {
  await page.clock.runFor(FULL_RUN_MS);
  await expectDone(page);
  return drawing(page, canvas);
}

/** Pixel measurements that stay the same across platforms. */
export function measure(canvas: Locator) {
  return canvas.evaluate((element: HTMLCanvasElement) => {
    const { width, height } = element;
    const data = element
      .getContext('2d')
      ?.getImageData(0, 0, width, height).data;
    let wallPixels = 0;
    let cursor: { x: number; y: number } | null = null;
    let left = width;
    let top = height;
    let right = 0;
    let bottom = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const [r = 0, g = 0, b = 0, a = 0] =
          data?.subarray((y * width + x) * 4) ?? [];
        if (a === 0) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + 1);
        bottom = Math.max(bottom, y + 1);
        // Walls are the only white pixels, so opening one removes some.
        if (Math.min(r, g, b, a) > 250) wallPixels++;
        if (`${[r, g, b, a]}` === '236,233,168,255') cursor ??= { x, y };
      }
    }
    return {
      width,
      height,
      wallPixels,
      /** Top left corner of the yellow square, if there is one. */
      cursor,
      // Empty space around the drawing on each side.
      margins: [left, top, width - right, height - bottom],
    };
  });
}
