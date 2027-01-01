/** @jest-environment node */

import { GET as getLatest } from '../latest/route';
import { GET as getLegacyVersion } from './route';

afterEach(() => jest.restoreAllMocks());

it('advertises a newer build without requiring the installed 1.0.40 app to update', async () => {
  const fetchRelease = jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({
    tag_name: 'mobile-latest',
    body: 'Build code: 42\nSigning: production\n',
    assets: [{ name: 'GameVerse.apk', size: 1_048_576, state: 'uploaded' }],
  }));

  const legacy = getLegacyVersion();
  expect(legacy.status).toBe(200);
  await expect(legacy.json()).resolves.toEqual({ minimumBuild: null });
  expect(fetchRelease).not.toHaveBeenCalled();

  const latest = await getLatest();
  expect(latest.status).toBe(200);
  await expect(latest.json()).resolves.toEqual({ latestBuild: 42 });
});

it('reports a release lookup failure only to clients with optional notices', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));
  expect((await getLatest()).status).toBe(503);
  const legacy = getLegacyVersion();
  expect(legacy.status).toBe(200);
  await expect(legacy.json()).resolves.toEqual({ minimumBuild: null });
});
