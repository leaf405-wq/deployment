import { useId } from "react";
import type { Tone } from "../types";

const stroke: Record<Tone, string> = {
  up: "#d22525",
  down: "#0e7a45",
  flat: "#8a7460",
  wait: "#c8b59a",
};

export function Spark({ points, tone }: { points: number[]; tone: Tone }) {
  const rawId = useId();
  const grad = `spark-${rawId.replace(/:/g, "")}`;
  if (points.length < 2) {
    return <div className="spark spark-empty" aria-hidden="true" />;
  }
  const width = 160;
  const height = 42;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const coords = points.map((point, index) => {
    const x = (index / (points.length - 1)) * width;
    const y = height - ((point - min) / span) * (height - 6) - 3;
    return [x, y] as const;
  });
  const line = coords
    .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L${width} ${height} L0 ${height} Z`;
  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="最近走势">
      <defs>
        <linearGradient id={grad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke[tone]} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke[tone]} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${grad})`} />
      <path d={line} fill="none" stroke={stroke[tone]} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
