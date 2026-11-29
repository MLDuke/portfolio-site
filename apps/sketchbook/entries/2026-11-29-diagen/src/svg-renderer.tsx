// Draws a draw list as SVG. It knows nothing about the world, only DrawItem.

import type { DrawItem } from "./draw.ts";

interface Props {
  items: DrawItem[];
  width: number;
  height: number;
  /** Space around the bounds, so dots on the edge aren't clipped. */
  pad: number;
}

export function SvgRenderer({ items, width, height, pad }: Props) {
  return (
    <svg
      width={width}
      height={height}
      viewBox={`${-pad} ${-pad} ${width} ${height}`}
      style={{ display: "block" }}
      role="img"
      aria-label="Generated diagram"
    >
      {items.map((item, i) => {
        switch (item.kind) {
          case "line":
            return (
              <line
                key={i}
                x1={item.x1}
                y1={item.y1}
                x2={item.x2}
                y2={item.y2}
                stroke={item.stroke}
                strokeWidth={item.width}
                strokeOpacity={item.alpha}
              />
            );
          case "circle":
            return <circle key={i} cx={item.x} cy={item.y} r={item.r} fill={item.fill} />;
        }
      })}
    </svg>
  );
}
