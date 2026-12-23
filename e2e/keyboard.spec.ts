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
  test,
} from './maze-fixtures';

const LEVERS = [
  { name: 'FPS', min: 10, max: 200, step: 5 },
  { name: 'Cell Size', min: 10, max: 25, step: 5 },
  { name: 'Border Weight', min: 1, max: 5, step: 1 },
  { name: 'Grid Columns', min: 5, max: 25, step: 5 },
  { name: 'Grid Rows', min: 5, max: 25, step: 5 },
];

const volumeSlider = (page: Page) => lever(page, 'Volume');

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

  await volume.focus();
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

test('turns the sound on with only the keyboard, from page load', async ({
  page,
}) => {
  await page.goto('/');
  for (const { name } of LEVERS) {
    await page.keyboard.press('Tab');
    await expect(lever(page, name)).toBeFocused();
  }
  await page.keyboard.press('Tab');
  await expect(button(page, 'Mute/Unmute')).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await expect(volumeSlider(page)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(volumeSlider(page)).toHaveValue('0.6');
  await expectReadyToStart(page);
});

for (const key of ['Space', 'Enter']) {
  /** Holds the key long enough for the browser to repeat it. */
  async function hold(page: Page) {
    for (let press = 0; press < 4; press++) await page.keyboard.down(key);
    await page.keyboard.up(key);
  }

  for (const [action, press] of [
    ['pressing', (page: Page) => page.keyboard.press(key)],
    ['holding', hold],
  ] as const) {
    test(`${action} ${key} on a sound button toggles it once`, async ({
      page,
      canvas,
    }) => {
      const volume = volumeSlider(page);
      await page.keyboard.press('Enter');
      await expectPlaying(page);

      await button(page, 'Mute/Unmute').focus();
      await press(page);
      await expect(volume).toBeEnabled();
      await press(page);
      await expect(volume).toBeDisabled();

      await button(page, 'Scale').focus();
      await press(page);
      await expect(button(page, 'Arpeggio')).toBeFocused();
      await press(page);
      await expect(button(page, 'Scale')).toBeFocused();

      // The maze kept playing, and the other shortcuts still work here.
      await expectPlaying(page);
      await expectAnimating(page, canvas, 2);
      await page.keyboard.press('Escape');
      await expectReadyToStart(page);
    });

    test(`${action} ${key} on a playback button does what it says once`, async ({
      page,
      canvas,
    }) => {
      await button(page, 'Play').focus();
      await press(page);
      await expectPlaying(page);
      await expectAnimating(page, canvas, 2);
      await expect(button(page, 'Pause')).toBeFocused();
      await press(page);
      await expectPaused(page);
      await expectHeld(page, canvas);

      const paused = await drawing(page, canvas);
      await button(page, 'Step forward').focus();
      await press(page);
      expect(await drawing(page, canvas)).not.toBe(paused);
      await expectPaused(page);
      await expectHeld(page, canvas);

      // Stop and Restart lose focus here, which must not start a new run.
      await button(page, 'Stop').focus();
      await press(page);
      await expectReadyToStart(page);
      await expectFrozen(page, canvas);

      await button(page, 'Play').focus();
      await press(page);
      await finish(page, canvas);
      await button(page, 'Restart').focus();
      await press(page);
      await expectReadyToStart(page);
      await expectFrozen(page, canvas);
    });
  }
}

test('shows a focus outline on the Scale switch', async ({ page, canvas }) => {
  await expect(canvas).toBeVisible();
  const outline = () =>
    button(page, 'Scale').evaluate((element) => {
      const { outlineStyle, outlineWidth, outlineColor } =
        getComputedStyle(element);
      return `${outlineStyle} ${outlineWidth} ${outlineColor}`;
    });

  await button(page, 'Mute/Unmute').focus();
  expect(await outline()).toContain('none');
  await page.keyboard.press('Tab');
  await expect(button(page, 'Scale')).toBeFocused();
  // Lc 60 or more (APCA) on every color of the page gradient.
  expect(await outline()).toBe('solid 3px rgb(30, 64, 175)');
});
