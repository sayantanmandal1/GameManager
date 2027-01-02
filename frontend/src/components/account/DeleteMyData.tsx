'use client';

import { useState } from 'react';
import { ApiError, apiDeleteAuthorized } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';

type Status = 'idle' | 'confirming' | 'deleting' | 'deleted' | 'in_game' | 'error';

export function DeleteMyData() {
  const token = useAuthStore((state) => state.token);
  const username = useAuthStore((state) => state.user?.username);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const logout = useAuthStore((state) => state.logout);
  const [status, setStatus] = useState<Status>('idle');

  const deleteData = async () => {
    if (!token) return;
    setStatus('deleting');
    try {
      await apiDeleteAuthorized('/account', token);
      logout();
      setStatus('deleted');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setStatus('in_game');
        return;
      }
      setStatus('error');
    }
  };

  if (status === 'deleted') {
    return (
      <p role="status" className="rounded-xl border border-game-mint/40 p-4 text-game-mint">
        Your guest profile and room memberships were deleted, and you were signed out on this device.
      </p>
    );
  }

  if (!hasHydrated || !token) {
    return (
      <p className="rounded-xl border border-game-border p-4 text-game-muted">
        Open this page on the device and browser where you play to delete your data instantly. If you are no longer signed
        in there, your guest profile is removed automatically after an hour of inactivity, or you can email us.
      </p>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-game-border p-4">
      <p>
        Signed in as <strong className="text-white">{username ?? 'guest'}</strong>. Deleting removes your guest profile,
        your room memberships and moderation reports linked to you, and signs you out.
      </p>
      {status === 'in_game' && (
        <p role="alert" className="text-amber-300">
          You are in a game that is still in progress. Finish or leave that game, then try again.
        </p>
      )}
      {status === 'error' && (
        <p role="alert" className="text-red-400">
          Deletion could not be completed. Check your connection and try again, or email us.
        </p>
      )}
      {status === 'confirming' ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={deleteData}
            className="min-h-11 rounded-xl bg-red-500 px-4 font-semibold text-white hover:bg-red-600"
          >
            Yes, delete my data
          </button>
          <button
            type="button"
            onClick={() => setStatus('idle')}
            className="min-h-11 rounded-xl border border-game-border px-4 font-semibold"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={status === 'deleting'}
          onClick={() => setStatus('confirming')}
          className="min-h-11 rounded-xl border border-red-500/60 px-4 font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-50"
        >
          {status === 'deleting' ? 'Deleting…' : 'Delete my data'}
        </button>
      )}
    </div>
  );
}
