import { WEB_URL } from '../config.ts';

export const ANDROID_UPDATE_URL = `${WEB_URL}/download/android`;

export function allowsDirectApkUpdates(distribution: string | undefined): boolean {
  return distribution === 'direct';
}

export async function hasAndroidUpdate(build: number, signal: AbortSignal): Promise<boolean> {
  if (!Number.isSafeInteger(build) || build < 1) throw new Error('Invalid Android build code');

  const response = await fetch(`${ANDROID_UPDATE_URL}/latest`, { signal });
  if (!response.ok) throw new Error(`Android update check failed (${response.status})`);
  const release: { latestBuild?: unknown } | null = await response.json();
  const latest = release?.latestBuild;
  if (latest === null) return false;
  if (typeof latest !== 'number' || !Number.isSafeInteger(latest) || latest < 1) {
    throw new Error('Invalid Android release build');
  }
  return build < latest;
}
