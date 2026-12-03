'use client';

import { useEffect } from 'react';

export default function DisableNumberScroll() {
  useEffect(() => {
    const handleWheel = () => {
      const el = document.activeElement as HTMLInputElement | null;
      if (el && el.tagName === 'INPUT' && el.type === 'number') {
        el.blur();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLInputElement | null;
      if (
        el &&
        el.tagName === 'INPUT' &&
        el.type === 'number' &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener('wheel', handleWheel, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('wheel', handleWheel);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return null;
}