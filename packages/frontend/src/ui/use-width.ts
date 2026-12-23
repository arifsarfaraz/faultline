import { useLayoutEffect, useRef, useState } from 'react';

/** Width of an element, so a drawing can use real pixels and readable text. */
export function useWidth<T extends HTMLElement>(initial = 400) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useLayoutEffect(() => {
    const element = ref.current!;
    const measure = () => {
      if (element.clientWidth > 0) setWidth(element.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}
