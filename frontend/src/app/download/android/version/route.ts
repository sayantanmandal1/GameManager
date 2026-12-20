import { getRequiredAndroidBuild } from '@/lib/androidRelease';

const headers = { 'Cache-Control': 'no-store' };

export async function GET() {
  try {
    return Response.json({ minimumBuild: await getRequiredAndroidBuild() }, { headers });
  } catch {
    console.warn('Could not verify the mandatory Android build against the stable release.');
    return Response.json({ error: 'Android update check unavailable' }, { status: 503, headers });
  }
}
