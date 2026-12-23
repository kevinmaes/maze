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

  it.each(['Enter', ' '])('reserves "%s" for the global shortcuts', (key) => {
    expect(press(key)).toBe(false);
  });
});
