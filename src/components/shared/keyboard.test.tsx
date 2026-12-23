import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithAppMachine } from '../../test/renderWithAppMachine';
import { Audio } from '../Audio/Audio';
import { Levers } from '../Levers/Levers';

describe.each([
  ['Levers', Levers],
  ['Audio', Audio],
])('%s keyboard handling', (_name, Form) => {
  const press = (key: string) => {
    renderWithAppMachine(<Form />);
    const [slider] = screen.getAllByRole('slider');
    if (!slider) throw new Error('No slider was rendered');
    // fireEvent returns false when the default action was prevented.
    return fireEvent.keyDown(slider, { key });
  };

  it.each([
    'Tab',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'Home',
    'End',
    'PageUp',
    'PageDown',
  ])('leaves %s to the browser', (key) => {
    expect(press(key)).toBe(true);
  });

  it.each(['Enter', ' '])(
    'reserves "%s" on a slider for the global shortcuts',
    (key) => {
      expect(press(key)).toBe(false);
    }
  );
});

it.each([
  ['Enter', 'Mute/Unmute'],
  [' ', 'Mute/Unmute'],
  ['Enter', 'Scale'],
  [' ', 'Scale'],
])('leaves "%s" on the %s button to the browser', (key, name) => {
  renderWithAppMachine(<Audio />);

  expect(fireEvent.keyDown(screen.getByRole('button', { name }), { key })).toBe(
    true
  );
});
