import {
  ANDROID_STABLE_APK_URL,
  formatApkSize,
  getLatestAndroidRelease,
  getRequiredAndroidBuild,
} from './androidRelease';

const SHA = 'a'.repeat(64);
const COMMIT = 'b'.repeat(40);

function respond(body: unknown, ok = true) {
  return Promise.resolve({ ok, json: () => Promise.resolve(body) } as Response);
}

describe('getLatestAndroidRelease', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe('getRequiredAndroidBuild', () => {
    const originalFetch = global.fetch;
    const release = {
      tag_name: 'mobile-latest',
      body: 'Build code: 42\nSigning: production\n',
      assets: [{ name: 'GameVerse.apk', size: 1_048_576, state: 'uploaded' }],
    };

    afterEach(() => { global.fetch = originalFetch; });

    it('requires the published APK build code, not the human-readable version', async () => {
      global.fetch = jest.fn(() => respond({ ...release, name: 'GameVerse for Android 1.0.99' }));
      await expect(getRequiredAndroidBuild()).resolves.toBe(42);
    });

    it('allows migration before the first mandatory release', async () => {
      global.fetch = jest.fn(() => respond({ ...release, body: 'Version: 1.0.39\nSigning: production\n' }));
      await expect(getRequiredAndroidBuild()).resolves.toBeNull();
    });

    it.each([
      { ...release, assets: [{ ...release.assets[0], name: 'GameVerse-incoming.apk' }] },
      { ...release, body: 'Build code: 42\nSigning: ephemeral\n' },
      { ...release, body: 'Build code: 42oops\nSigning: production\n' },
      { ...release, prerelease: true },
      null,
    ])('does not advertise a required build from unavailable or invalid release data', async (data) => {
      global.fetch = jest.fn(() => respond(data));
      await expect(getRequiredAndroidBuild()).rejects.toThrow();
    });
  });

  it('reads version, checksum and signing from the rolling latest release', async () => {
    global.fetch = jest.fn().mockImplementation(() => respond({
      tag_name: 'mobile-latest',
      name: 'GameVerse for Android 1.0.42',
      body: `Version: 1.0.42\nCommit: ${COMMIT}\nSHA-256: ${SHA}\nSigning: production\n`,
      assets: [{ name: 'GameVerse.apk', size: 37_714_335, updated_at: '2026-10-17T10:00:00Z', browser_download_url: 'https://example.test/GameVerse.apk' }],
    })) as unknown as typeof fetch;

    await expect(getLatestAndroidRelease()).resolves.toEqual({
      downloadUrl: ANDROID_STABLE_APK_URL,
      version: '1.0.42',
      publishedAt: '2026-10-17T10:00:00Z',
      sizeBytes: 37_714_335,
      sha256: SHA,
      commit: COMMIT,
      signedForUpdates: true,
      source: 'latest',
    });
  });

  it('falls back to the newest per-commit build before the first rolling release', async () => {
    global.fetch = jest.fn()
      .mockImplementationOnce(() => respond({ message: 'Not Found' }, false))
      .mockImplementationOnce(() => respond([
        { tag_name: 'v1-web', assets: [] },
        {
          tag_name: `mobile-${COMMIT}`,
          name: 'GameVerse Android bbbbbbb',
          body: `Automated installable Android APK. Signing mode: ephemeral. SHA-256: ${SHA}.`,
          assets: [{ name: 'GameVerse-bbbbbbb.apk', size: 1_048_576, browser_download_url: 'https://example.test/commit.apk' }],
        },
      ])) as unknown as typeof fetch;

    const release = await getLatestAndroidRelease();
    expect(release).toMatchObject({
      downloadUrl: 'https://example.test/commit.apk',
      version: null,
      commit: COMMIT,
      sha256: SHA,
      signedForUpdates: false,
      source: 'commit',
    });
  });

  it('never throws and keeps the stable link when GitHub is unreachable', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
    await expect(getLatestAndroidRelease()).resolves.toMatchObject({
      downloadUrl: ANDROID_STABLE_APK_URL,
      source: 'fallback',
    });
  });

  it('formats APK sizes in megabytes', () => {
    expect(formatApkSize(37_714_335)).toBe('36.0 MB');
    expect(formatApkSize(null)).toBeNull();
  });
});
