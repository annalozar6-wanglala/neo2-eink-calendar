import { describe, expect, it } from 'vitest';
import { bootstrapApp } from '../src/main.js';

describe('app UI integration (4 views & Wuhan default)', () => {
  it('mounts cleanly offline, displays Wuhan default city, 42-cell grid, and switches all 4 tabs', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const mountEl = document.getElementById('app');
    const app = bootstrapApp(mountEl);

    expect(mountEl.querySelector('.clock-display')).not.toBeNull();
    expect(mountEl.querySelectorAll('.cal-cell')).toHaveLength(42);
    expect(mountEl.querySelector('.weather-city')?.textContent).toBe('武汉');

    // Switch to Agenda
    mountEl.querySelector('[data-tab="agenda"]').click();
    expect(mountEl.querySelector('.todo-input')).not.toBeNull();

    // Switch to News (AI Tech Brief)
    mountEl.querySelector('[data-tab="news"]').click();
    expect(mountEl.querySelector('.news-view')).not.toBeNull();
    expect(mountEl.querySelector('.news-masthead-title')?.textContent).toBe('每日简报');

    // Switch to Gallery
    mountEl.querySelector('[data-tab="gallery"]').click();
    expect(mountEl.querySelector('.gallery-quote-text')).not.toBeNull();
    expect(mountEl.querySelector('.gallery-art-stage svg')).not.toBeNull();

    app.destroy();
  });
});
