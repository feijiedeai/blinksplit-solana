"use client";

import React, { useId } from "react";

interface SparklineSvgProps {
  points: number[];
  strokeColor: string;
  width?: number;
  height?: number;
}

export function SparklineSvg({
  points,
  strokeColor,
  width = 116,
  height = 30,
}: SparklineSvgProps) {
  const gradientId = useId();

  if (!points || points.length < 2) {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden="true"
        className="overflow-visible"
      >
        <line
          x1={2}
          y1={height / 2}
          x2={width - 2}
          y2={height / 2}
          stroke={strokeColor}
          strokeWidth={1.5}
          strokeDasharray="3 3"
          opacity={0.5}
        />
      </svg>
    );
  }

  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min;
  const padY = 4;
  const padX = 2;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = points.map((val, idx) => {
    const x = padX + (idx / (points.length - 1)) * innerW;
    const normalized = range > 1e-12 ? (val - min) / range : 0.5;
    const y = padY + (1 - normalized) * innerH;
    return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x},${pt.y}`)
    .join(" ");

  const areaPath = `${linePath} L${coords[coords.length - 1].x},${height - 1} L${coords[0].x},${height - 1} Z`;
  const lastPt = coords[coords.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      className="h-[30px] w-full overflow-visible"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradientId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={lastPt.x} cy={lastPt.y} r={2.2} fill={strokeColor} />
    </svg>
  );
}
