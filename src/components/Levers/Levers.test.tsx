import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithAppMachine } from '../../test/renderWithAppMachine';
import { Levers } from './Levers';

describe('Levers', () => {
  it.each([
    ['FPS', 'fps', 200],
    ['Cell Size', 'cellSize', 25],
    ['Border Weight', 'borderWeight', 5],
    ['Grid Columns', 'gridColumns', 5],
    ['Grid Rows', 'gridRows', 5],
  ] as const)(
    'updates only its generation parameter when %s changes',
    (label, name, value) => {
      const { actor } = renderWithAppMachine(<Levers />);
      const params = actor.getSnapshot().context.generationParams;
      const slider = screen.getByRole('slider', { name: new RegExp(label) });

      // user-event does not support dragging range inputs; dispatch their change event.
      fireEvent.change(slider, { target: { value: String(value) } });

      expect(actor.getSnapshot().context.generationParams).toEqual({
        ...params,
        [name]: value,
      });
      expect(
        screen.getByRole('slider', { name: `${label} (${value})` })
      ).toHaveValue(String(value));
    }
  );

  it('disables its fieldset and sliders while playing and paused', () => {
    const { actor } = renderWithAppMachine(<Levers />);
    const fieldset = screen.getByRole('group');
    expect(fieldset).toBeEnabled();

    act(() => actor.send({ type: 'controls.play' }));

    expect(fieldset).toBeDisabled();
    for (const slider of screen.getAllByRole('slider'))
      expect(slider).toBeDisabled();
    act(() => actor.send({ type: 'controls.pause' }));
    expect(fieldset).toBeDisabled();
    act(() => actor.send({ type: 'controls.stop' }));
    expect(fieldset).toBeEnabled();
  });
});
