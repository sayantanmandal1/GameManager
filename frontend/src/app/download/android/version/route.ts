export function GET() {
  // The installed 1.0.40 app blocks launch on errors or a minimum above its build.
  // Keep its endpoint independent of release metadata so users can always continue.
  return Response.json({ minimumBuild: null }, { headers: { 'Cache-Control': 'no-store' } });
}
