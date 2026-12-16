import { useMemo } from 'react';
import { qrMatrix } from '../lib/qrCode';

/** A QR code drawn as an SVG (dark modules as one path), with the standard 4-module quiet zone. */
export function QrCode({ value, size = 192, label }: { value: string; size?: number; label: string }) {
  const { d, n } = useMemo(() => {
    const m = qrMatrix(value);
    let path = '';
    m.forEach((row, y) => row.forEach((on, x) => on && (path += `M${x + 4} ${y + 4}h1v1h-1z`)));
    return { d: path, n: m.length + 8 };
  }, [value]);
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" className="rounded-lg bg-white">
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
