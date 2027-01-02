'use client';

import { useEffect, useRef, useState } from 'react';
import { getSocket } from '@/lib/socket';
import { LOBBY_EVENTS } from '@/shared';
import { useBlockStore } from '@/stores/blockStore';

const REASONS = [
  { value: 'abuse', label: 'Harassment or bullying' },
  { value: 'hate', label: 'Hate speech' },
  { value: 'sexual', label: 'Sexual content' },
  { value: 'spam', label: 'Spam or scam' },
  { value: 'cheating', label: 'Cheating' },
  { value: 'other', label: 'Something else' },
] as const;

interface ChatMessageActionsProps {
  userId: string;
  username: string;
  message: string;
}

export function ChatMessageActions({ userId, username, message }: ChatMessageActionsProps) {
  const block = useBlockStore((state) => state.block);
  const [mode, setMode] = useState<'idle' | 'choosing' | 'sent' | 'failed'>('idle');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const report = (reason: string) => {
    const socket = getSocket();
    if (!socket || !reason) return;
    // Per-request acknowledgement so concurrent reports can't receive each other's results.
    socket
      .timeout(10_000)
      .emit(
        LOBBY_EVENTS.CHAT_REPORT,
        { targetUserId: userId, reason, message },
        (err: Error | null, result?: { ok?: boolean }) => {
          if (mounted.current) setMode(!err && result?.ok ? 'sent' : 'failed');
        },
      );
  };

  return (
    <span className="ml-1 inline-flex flex-wrap items-center gap-1 align-middle text-[11px]">
      {mode === 'choosing' ? (
        <select
          aria-label={`Reason for reporting ${username}`}
          defaultValue=""
          onChange={(event) => report(event.target.value)}
          className="min-h-8 rounded-lg border border-white/10 bg-black px-1 text-white"
        >
          <option value="" disabled>Reason…</option>
          {REASONS.map((reason) => (
            <option key={reason.value} value={reason.value}>{reason.label}</option>
          ))}
        </select>
      ) : mode === 'sent' ? (
        <span className="text-game-mint">Reported</span>
      ) : (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setMode('choosing');
          }}
          className="min-h-8 rounded-lg px-1.5 text-white/50 hover:bg-white/5 hover:text-white"
        >
          {mode === 'failed' ? 'Report failed, retry' : 'Report'}
        </button>
      )}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          block(userId, username);
        }}
        aria-label={`Block ${username}`}
        className="min-h-8 rounded-lg px-1.5 text-white/50 hover:bg-white/5 hover:text-white"
      >
        Block
      </button>
    </span>
  );
}

/** Shows moderation notices and blocked-player controls in a chat panel. */
export function ChatSafetyBar() {
  const blockedCount = useBlockStore((state) => Object.keys(state.blocked).length);
  const unblockAll = useBlockStore((state) => state.unblockAll);
  const [mutedNotice, setMutedNotice] = useState<string | null>(null);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onError = (error: { code?: string; message?: string }) => {
      if (error?.code === 'CHAT_MUTED') {
        setMutedNotice(error.message ?? 'Chat is temporarily disabled for your account.');
      }
    };
    socket.on(LOBBY_EVENTS.ERROR, onError);
    return () => {
      socket.off(LOBBY_EVENTS.ERROR, onError);
    };
  }, []);

  if (!mutedNotice && blockedCount === 0) return null;

  return (
    <div className="space-y-1 border-b border-white/[0.06] px-3 py-1.5 text-[11px] text-game-muted">
      {mutedNotice && <p role="alert" className="text-amber-300">{mutedNotice}</p>}
      {blockedCount > 0 && (
        <p>
          {blockedCount} blocked {blockedCount === 1 ? 'player' : 'players'} hidden.{' '}
          <button type="button" onClick={unblockAll} className="min-h-8 underline hover:text-white">
            Unblock all
          </button>
        </p>
      )}
    </div>
  );
}
