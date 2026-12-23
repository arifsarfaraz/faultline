import { vi } from 'vitest';

/** The parts of a real browser that the chart measures and jsdom leaves out. */
export function pretendToBeABrowser({ width = 900, height = 600 } = {}) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      // Less motion: the chart then arrives at once instead of gliding there.
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  // Chrome answers with a promise, which an effect must not hand on to React.
  Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as () => void;
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height);
}
