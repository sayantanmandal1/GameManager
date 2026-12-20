'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useIsNativeApp } from '@/lib/nativeApp';

export function LegacyAndroidUpdateGate({ children, downloadUrl }: {
  children: ReactNode;
  downloadUrl: string;
}) {
  const isNative = useIsNativeApp();
  if (!isNative || /\bGameVerseUpdateGate\/1\b/.test(navigator.userAgent)) return children;
  return <LegacyUpdateCheck downloadUrl={downloadUrl}>{children}</LegacyUpdateCheck>;
}

function LegacyUpdateCheck({ children, downloadUrl }: { children: ReactNode; downloadUrl: string }) {
  const [status, setStatus] = useState<'checking' | 'allowed' | 'required' | 'unavailable'>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let pending: AbortController | undefined;
    const check = async () => {
      if (pending || document.visibilityState === 'hidden') return;
      const request = new AbortController();
      pending = request;
      const timeout = setTimeout(() => request.abort(), 10_000);
      try {
        const response = await fetch('/download/android/version', { signal: request.signal });
        if (!response.ok) throw new Error('Android update check unavailable');
        const policy: { minimumBuild?: unknown } | null = await response.json();
        const minimum = policy?.minimumBuild;
        if (minimum !== null && (typeof minimum !== 'number' || !Number.isSafeInteger(minimum) || minimum < 1)) {
          throw new Error('Invalid Android update policy');
        }
        if (active) setStatus(minimum === null ? 'allowed' : 'required');
      } catch {
        if (active) setStatus((previous) => previous === 'required' ? previous : 'unavailable');
      } finally {
        clearTimeout(timeout);
        pending = undefined;
      }
    };
    void check();
    document.addEventListener('visibilitychange', check);
    const interval = setInterval(check, 300_000);
    return () => {
      active = false;
      pending?.abort();
      document.removeEventListener('visibilitychange', check);
      clearInterval(interval);
    };
  }, [attempt]);

  if (status === 'allowed') return children;
  const required = status === 'required';
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      {status === 'checking' ? (
        <p role="status">Checking for updates...</p>
      ) : (
        <>
          <h1 className="text-2xl font-bold">{required ? 'Update required' : 'Could not check for updates'}</h1>
          <p className="text-game-muted">
            {required ? 'Download and install the latest GameVerse APK to keep playing.'
              : 'Check your internet connection and try again.'}
          </p>
          {required ? (
            <a className="underline" href={downloadUrl}>Download update</a>
          ) : (
            <button className="underline" type="button" onClick={() => {
              setStatus('checking');
              setAttempt((value) => value + 1);
            }}>Check again</button>
          )}
        </>
      )}
    </main>
  );
}
