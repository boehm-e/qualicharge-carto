/** Pixel geometry keeps every corner circular regardless of the label width. */
export function getMarkerShape(
  width: number,
  bodyHeight: number,
  tipHeight = 12,
  cornerRadius = 20,
) {
  const radius = Math.min(cornerRadius, width / 2, bodyHeight / 2);
  const tipHalfWidth = Math.min(9, width / 5);
  const rightJoin = width / 2 + tipHalfWidth;
  const leftJoin = width / 2 - tipHalfWidth;
  const cornerCenter = width - radius;
  const joinsCorner = rightJoin > cornerCenter;
  const joinY = joinsCorner
    ? bodyHeight - radius + Math.sqrt(radius ** 2 - (rightJoin - cornerCenter) ** 2)
    : bodyHeight;
  const upperEdge = `M ${radius} 0 H ${width - radius} A ${radius} ${radius} 0 0 1 ${width} ${radius}`;
  const rightCorner = joinsCorner
    ? `A ${radius} ${radius} 0 0 1 ${rightJoin} ${joinY}`
    : `A ${radius} ${radius} 0 0 1 ${width - radius} ${bodyHeight} H ${rightJoin}`;
  const leftCorner = joinsCorner
    ? `A ${radius} ${radius} 0 0 1 0 ${bodyHeight - radius}`
    : `H ${radius} A ${radius} ${radius} 0 0 1 0 ${bodyHeight - radius}`;

  return {
    viewBox: `0 0 ${width} ${bodyHeight + tipHeight}`,
    outline: `${upperEdge} V ${bodyHeight - radius} ${rightCorner} L ${width / 2} ${bodyHeight + tipHeight} L ${leftJoin} ${joinY} ${leftCorner} V ${radius} A ${radius} ${radius} 0 0 1 ${radius} 0 Z`,
    pointer: `M ${leftJoin} ${joinY} L ${width / 2} ${bodyHeight + tipHeight} L ${rightJoin} ${joinY} Z`,
  };
}
