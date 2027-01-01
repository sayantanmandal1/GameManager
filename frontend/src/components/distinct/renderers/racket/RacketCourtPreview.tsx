import { RACKET_COURTS, RACKET_MATCH_FORMATS, type RacketSportKey } from '@/shared';
import { DISTINCT_GAME_UI } from '@/lib/distinctGames';
import { RacketCourt2D } from './RacketCourt2D';

/** Static catalog preview: the court, both players and a ball in flight. */
export function RacketCourtPreview({ sport }: Readonly<{ sport: RacketSportKey }>) {
  const court = RACKET_COURTS[sport];
  const ui = DISTINCT_GAME_UI[sport];
  const body = sport === 'table-tennis' ? 0.16 : 0.42;
  const ball = sport === 'table-tennis' ? 0.05 : 0.18;
  return (
    <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/15 shadow-2xl" style={{ background: ui.surface }} data-racket-preview={sport}>
      <RacketCourt2D sport={sport} viewerSide={1} label={`${ui.name} court preview`} className="block aspect-[3/4] w-full">
        <circle cx={court.halfWidth * 0.3} cy={court.halfLength * 0.9} r={body} fill={ui.accent} stroke="#0b1020" strokeWidth={body * 0.2} />
        <circle cx={-court.halfWidth * 0.4} cy={-court.halfLength * 0.85} r={body} fill="#f2f2f2" stroke="#0b1020" strokeWidth={body * 0.2} />
        <path
          d={`M ${court.halfWidth * 0.3} ${court.halfLength * 0.85} Q 0 ${-court.halfLength * 0.1} ${-court.halfWidth * 0.55} ${-court.halfLength * 0.55}`}
          fill="none"
          stroke={ui.accent}
          strokeWidth={ball * 0.5}
          strokeDasharray={`${ball} ${ball}`}
          opacity={0.75}
        />
        <circle cx={-court.halfWidth * 0.55} cy={-court.halfLength * 0.55} r={ball} fill={sport === 'table-tennis' ? '#ff8a3d' : sport === 'tennis' ? '#d7f24a' : '#ffffff'} />
      </RacketCourt2D>
      <p className="absolute inset-x-0 bottom-0 bg-black/55 px-4 py-2 text-center text-xs font-semibold text-white/85">{RACKET_MATCH_FORMATS[sport]}</p>
    </div>
  );
}
