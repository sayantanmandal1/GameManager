import type { ReactNode, Ref } from 'react';
import { RACKET_COURTS, type RacketSportKey } from '@/shared';

const SURFACES: Record<RacketSportKey, { outer: string; inner: string; line: string }> = {
  tennis: { outer: '#2f7752', inner: '#2b5ea8', line: '#f4f7f2' },
  badminton: { outer: '#a8733f', inner: '#1e7456', line: '#f4f7f2' },
  'table-tennis': { outer: '#7a2430', inner: '#1d4f9a', line: '#f6f8fb' },
};

export function racketCourtBounds(sport: RacketSportKey): { halfX: number; halfZ: number } {
  const court = RACKET_COURTS[sport];
  if (sport === 'tennis') return { halfX: 5.485 + 1.6, halfZ: court.halfLength + 3.2 };
  if (sport === 'badminton') return { halfX: 3.05 + 0.7, halfZ: court.halfLength + 1.2 };
  return { halfX: court.halfWidth + 0.55, halfZ: court.halfLength + 1.0 };
}

/** Top-down court in world metres, drawn from the viewer's end (their half at the bottom). */
export function RacketCourt2D({
  sport,
  viewerSide,
  children,
  svgRef,
  className,
  label,
}: Readonly<{
  sport: RacketSportKey;
  viewerSide: 1 | -1;
  children?: ReactNode;
  svgRef?: Ref<SVGSVGElement>;
  className?: string;
  label: string;
}>) {
  const court = RACKET_COURTS[sport];
  const colors = SURFACES[sport];
  const { halfX, halfZ } = racketCourtBounds(sport);
  const doublesHalf = sport === 'tennis' ? 5.485 : sport === 'badminton' ? 3.05 : court.halfWidth;
  const line = sport === 'table-tennis' ? 0.02 : sport === 'tennis' ? 0.07 : 0.05;
  const lines: Array<[number, number, number, number]> = [];
  for (const sign of [-1, 1]) {
    lines.push([-doublesHalf, sign * court.halfLength, doublesHalf, sign * court.halfLength]);
    lines.push([sign * doublesHalf, -court.halfLength, sign * doublesHalf, court.halfLength]);
    if (sport !== 'table-tennis') lines.push([sign * court.halfWidth, -court.halfLength, sign * court.halfWidth, court.halfLength]);
    if (sport === 'tennis') lines.push([-court.halfWidth, sign * 6.4, court.halfWidth, sign * 6.4]);
    if (sport === 'badminton') {
      lines.push([-doublesHalf, sign * court.serviceDepth[0], doublesHalf, sign * court.serviceDepth[0]]);
      lines.push([-doublesHalf, sign * (court.halfLength - 0.76), doublesHalf, sign * (court.halfLength - 0.76)]);
      lines.push([0, sign * court.serviceDepth[0], 0, sign * court.halfLength]);
    }
  }
  if (sport === 'tennis') lines.push([0, -6.4, 0, 6.4]);
  if (sport === 'table-tennis') lines.push([0, -court.halfLength, 0, court.halfLength]);
  const s = viewerSide;
  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={label}
      viewBox={`${-halfX} ${-halfZ} ${halfX * 2} ${halfZ * 2}`}
      preserveAspectRatio="xMidYMid meet"
      className={className}
    >
      <rect x={-halfX} y={-halfZ} width={halfX * 2} height={halfZ * 2} fill={colors.outer} />
      <rect x={-doublesHalf} y={-court.halfLength} width={doublesHalf * 2} height={court.halfLength * 2} fill={colors.inner} />
      <g stroke={colors.line} strokeWidth={line} strokeLinecap="square">
        {lines.map(([x0, z0, x1, z1], index) => (
          <line key={index} x1={x0 * s} y1={z0 * s} x2={x1 * s} y2={z1 * s} />
        ))}
      </g>
      <line
        x1={-court.netHalfWidth}
        x2={court.netHalfWidth}
        y1={0}
        y2={0}
        stroke="#f8f8f2"
        strokeWidth={sport === 'table-tennis' ? 0.03 : 0.09}
        strokeDasharray={sport === 'table-tennis' ? undefined : '0.12 0.06'}
      />
      {children}
    </svg>
  );
}
