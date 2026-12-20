import { fireEvent, render, screen } from '@testing-library/react';
import { LegacyAndroidUpdateGate } from './LegacyAndroidUpdateGate';

const download = 'https://example.test/GameVerse.apk';
const originalFetch = global.fetch;
const setUserAgent = (value: string) => jest.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(value);

function renderGate() {
  render(<LegacyAndroidUpdateGate downloadUrl={download}><button>Join lobby</button></LegacyAndroidUpdateGate>);
}

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

it.each(['Mobile Chrome', 'GameVerseApp/2 GameVerseUpdateGate/1'])('leaves %s to its normal flow', (agent) => {
  setUserAgent(agent);
  global.fetch = jest.fn();
  renderGate();
  expect(screen.getByRole('button', { name: 'Join lobby' })).toBeVisible();
  expect(global.fetch).not.toHaveBeenCalled();
});

it('blocks an older APK from entering the lobby and provides the direct download', async () => {
  setUserAgent('Android GameVerseApp/2');
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ minimumBuild: 42 }) });
  renderGate();
  expect(await screen.findByRole('heading', { name: 'Update required' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Join lobby' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Download update' })).toHaveAttribute('href', download);
});

it('retries a failed check without letting the legacy APK enter gameplay first', async () => {
  setUserAgent('Android GameVerseApp/2');
  global.fetch = jest.fn().mockResolvedValueOnce({ ok: false, status: 503 })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ minimumBuild: null }) });
  renderGate();
  const retry = await screen.findByRole('button', { name: 'Check again' });
  expect(screen.queryByRole('button', { name: 'Join lobby' })).not.toBeInTheDocument();
  fireEvent.click(retry);
  expect(await screen.findByRole('button', { name: 'Join lobby' })).toBeVisible();
});
