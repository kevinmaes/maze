import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import {
  button,
  drawing,
  expectAnimating,
  expectDone,
  expectHeld,
  expectPaused,
  expectPlaying,
  expectReadyToStart,
  finish,
  lever,
  test,
} from './maze-fixtures';

const LEVERS = [
  { name: 'FPS', min: 10, max: 200, step: 5 },
  { name: 'Cell Size', min: 10, max: 25, step: 5 },
  { name: 'Border Weight', min: 1, max: 5, step: 1 },
  { name: 'Grid Columns', min: 5, max: 25, step: 5 },
  { name: 'Grid Rows', min: 5, max: 25, step: 5 },
];

// #1665: the volume label is not linked to its input yet.
const volumeSlider = (page: Page) => page.getByTestId('audio-volume');

/** Unmutes by mouse, because only the shortcuts use Space and Enter. */
async function focusVolume(page: Page) {
  await button(page, 'Mute/Unmute').click();
  await expect(volumeSlider(page)).toBeEnabled();
  await volumeSlider(page).focus();
}

test('Tab and Shift+Tab move through every slider and control', async ({
  page,
  canvas,
}) => {
  await expect(canvas).toBeVisible();
  await button(page, 'Mute/Unmute').click();
  const stops = [
    ...LEVERS.map(({ name }) => lever(page, name)),
    button(page, 'Mute/Unmute'),
    volumeSlider(page),
    button(page, 'Scale'),
    button(page, 'Play'),
  ];

  await lever(page, 'FPS').focus();
  for (const stop of stops.slice(1)) {
    await page.keyboard.press('Tab');
    await expect(stop).toBeFocused();
  }
  for (const stop of stops.toReversed().slice(1)) {
    await page.keyboard.press('Shift+Tab');
    await expect(stop).toBeFocused();
  }
});

for (const { name, min, max, step } of LEVERS) {
  test(`arrow and paging keys change ${name}`, async ({ page, canvas }) => {
    const slider = lever(page, name);
    const value = async () => Number(await slider.inputValue());
    await expect(canvas).toBeVisible();
    await slider.focus();

    await page.keyboard.press('End');
    await expect(slider).toHaveValue(String(max));
    await page.keyboard.press('Home');
    await expect(slider).toHaveValue(String(min));
    for (const [key, expected] of [
      ['ArrowRight', min + step],
      ['ArrowLeft', min],
      ['ArrowUp', min + step],
      ['ArrowDown', min],
    ] as const) {
      await page.keyboard.press(key);
      await expect(slider).toHaveValue(String(expected));
    }

    // Browsers choose the size of a page step.
    await page.keyboard.press('PageUp');
    await expect.poll(value).toBeGreaterThan(min);
    await page.keyboard.press('PageDown');
    await expect(slider).toHaveValue(String(min));

    await expect(lever(page, `${name} (${min})`)).toBeFocused();
    await expectReadyToStart(page);
  });
}

test('arrow keys on the volume slider do not step or restart the maze', async ({
  page,
  canvas,
}) => {
  const volume = volumeSlider(page);
  await page.keyboard.press('Enter');
  await expectAnimating(page, canvas, 2);
  await page.keyboard.press('Space');
  await expectPaused(page);
  await expectHeld(page, canvas);
  await focusVolume(page);

  const paused = await drawing(page, canvas);
  await page.keyboard.press('ArrowRight');
  await expect(volume).toHaveValue('0.6');
  expect(await drawing(page, canvas)).toBe(paused);

  // The same key still steps once focus is on another control.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('ArrowRight');
  await expect(volume).toHaveValue('0.6');
  expect(await drawing(page, canvas)).not.toBe(paused);

  await page.keyboard.press('Space');
  const finished = await finish(page, canvas);
  await volume.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(volume).toHaveValue('0.5');
  await expectDone(page);
  expect(await drawing(page, canvas)).toBe(finished);

  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('ArrowLeft');
  await expectReadyToStart(page);
  await expect(volume).toHaveValue('0.5');
});

test('Enter, Space and Escape stay shortcuts on a focused slider', async ({
  page,
  canvas,
}) => {
  const volume = volumeSlider(page);

  await lever(page, 'Grid Rows').focus();
  await page.keyboard.press('Enter');
  await expectPlaying(page);
  await expectAnimating(page, canvas, 2);

  await focusVolume(page);
  await page.keyboard.press('Space');
  await expectPaused(page);
  await page.keyboard.press('Enter');
  await expectPlaying(page);
  await page.keyboard.press('Escape');
  await expectReadyToStart(page);
  await lever(page, 'Grid Rows').focus();
  await page.keyboard.press('Space');
  await expectPlaying(page);

  // None of them mutes, changes the volume, or scrolls the page.
  await expect(volume).toBeEnabled();
  await expect(volume).toHaveValue('0.5');
  // Scrolling is animated in real time, so give it time to show up.
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
