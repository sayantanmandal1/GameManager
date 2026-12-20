import { WEB_URL } from '../config.ts';

export const ANDROID_UPDATE_URL = `${WEB_URL}/download/android`;

export async function requiresAndroidUpdate(build: number, signal: AbortSignal): Promise<boolean> {
  if (!Number.isSafeInteger(build) || build < 1) throw new Error('Invalid Android build code');

  const response = await fetch(`${ANDROID_UPDATE_URL}/version`, { signal });
  if (!response.ok) throw new Error(`Android update check failed (${response.status})`);
  const policy: { minimumBuild?: unknown } | null = await response.json();
  const minimum = policy?.minimumBuild;
  if (minimum === null) return false;
  if (typeof minimum !== 'number' || !Number.isSafeInteger(minimum) || minimum < 1) {
    throw new Error('Invalid Android update policy');
  }
  return build < minimum;
}
