import type React from 'react';

/** Whether a key event comes from a slider, where arrow keys change its value. */
export function isFromSlider({ target }: KeyboardEvent) {
  return target instanceof HTMLInputElement && target.type === 'range';
}

/** Whether a key event comes from a button, which Enter and Space press. */
export function isFromButton({ target }: Pick<Event, 'target'>) {
  return target instanceof HTMLButtonElement;
}

/**
 * Keeps Enter and Space on a form's sliders for the global shortcuts in
 * `Controls`. Otherwise Enter would also click the form's first button, and
 * Space would scroll the page. Buttons and other keys keep their browser
 * behavior.
 */
export function reserveEnterAndSpace(event: React.KeyboardEvent) {
  if ((event.key === 'Enter' || event.key === ' ') && !isFromButton(event)) {
    event.preventDefault();
  }
}
