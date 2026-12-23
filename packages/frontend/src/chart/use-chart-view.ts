import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  fit,
  MAX_K,
  smallestK,
  WORLD,
  worldY,
  type Box,
  type Size,
  type View,
} from './view';

const still = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Measures the frame, keeps `focus` in view, and lets people pan and zoom.
 *
 * Changing `focus` moves there. Resizing keeps the last place asked for.
 */
export function useChartView(focus: Box, padding: number) {
  const frame = useRef<HTMLDivElement>(null);
  const behavior = useRef<ZoomBehavior<HTMLDivElement, unknown> | null>(null);
  const shown = useRef<{ focus: Box; size: Size } | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [view, setView] = useState<View | null>(null);

  useLayoutEffect(() => {
    const element = frame.current!;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = element;
      if (width > 0 && height > 0) setSize({ width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = frame.current!;
    const created = zoom<HTMLDivElement, unknown>()
      .filter((event: Event) => {
        // One finger scrolls the page past the chart. Two move the chart.
        if (event.type.startsWith('touch')) {
          return (event as TouchEvent).touches.length > 1;
        }
        const { ctrlKey, button } = event as MouseEvent;
        return (!ctrlKey || event.type === 'wheel') && !button;
      })
      .on('zoom', ({ transform: { k, x, y } }) => setView({ k, x, y }));
    behavior.current = created;
    select(element).call(created).on('dblclick.zoom', null);
    return () => {
      select(element).on('.zoom', null);
    };
  }, []);

  useEffect(() => {
    if (!size) return;
    const { width, height } = size;
    const element = select(frame.current!);
    behavior
      .current!.extent([[0, 0], [width, height]])
      .scaleExtent([smallestK(size), MAX_K])
      .translateExtent([
        [WORLD.west, worldY(WORLD.north)],
        [WORLD.east, worldY(WORLD.south)],
      ]);
    const { k, x, y } = fit(focus, size, padding);
    const target = zoomIdentity.translate(x, y).scale(k);
    const isMove = shown.current !== null && shown.current.size === size;
    shown.current = { focus, size };
    if (isMove && !still()) {
      element
        .transition()
        .duration(750)
        .call(behavior.current!.transform, target);
    } else {
      element.interrupt().call(behavior.current!.transform, target);
    }
  }, [focus, padding, size]);

  const zoomBy = useCallback((factor: number) => {
    const element = select(frame.current!);
    if (still()) element.call(behavior.current!.scaleBy, factor);
    else element.transition().duration(220).call(behavior.current!.scaleBy, factor);
  }, []);

  const reset = useCallback(() => {
    if (!shown.current) return;
    const { k, x, y } = fit(shown.current.focus, shown.current.size, padding);
    const target = zoomIdentity.translate(x, y).scale(k);
    const element = select(frame.current!);
    if (still()) element.call(behavior.current!.transform, target);
    else {
      element.transition().duration(400).call(behavior.current!.transform, target);
    }
  }, [padding]);

  return { frame, size, view, zoomBy, reset };
}
