import type React from 'react';

/** Whether a key event comes from a slider, where arrow keys change its value. */
export function isFromSlider({ target }: KeyboardEvent) {
  return target instanceof HTMLInputElement && target.type === 'range';
}

/**
 * Keeps Enter and Space for the global shortcuts in `Controls`. Otherwise they
 * would also click a button in the form, and Space would scroll the page.
 * Every other key, such as Tab and the arrow keys, keeps its browser behavior.
 */
export function reserveEnterAndSpace(event: React.KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
  }
}
