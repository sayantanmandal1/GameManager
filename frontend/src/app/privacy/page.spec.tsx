import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PrivacyPage from './page';
import { useAuthStore } from '@/stores/authStore';

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  useAuthStore.setState({ token: null, user: null, isAuthenticated: false });
});

test('privacy notice provides self-service deletion and a contact', () => {
  render(<PrivacyPage />);

  expect(screen.getByRole('heading', { name: 'Delete your data' })).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'msayantan05@gmail.com' }).some(
    (link) => link.getAttribute('href')?.startsWith('mailto:msayantan05@gmail.com'),
  )).toBe(true);
  expect(screen.getByRole('link', { name: 'Terms and community guidelines' })).toHaveAttribute('href', '/terms');
});

test('signed-in player can delete their data after confirming', async () => {
  useAuthStore.setState({
    token: 'tok',
    user: { id: 'u1', username: 'San' } as never,
    isAuthenticated: true,
    hasHydrated: true,
  });
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 204, json: async () => ({}) });
  global.fetch = fetchMock as unknown as typeof fetch;

  render(<PrivacyPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Delete my data' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, delete my data' }));

  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('deleted'));
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/account$/), expect.objectContaining({
    method: 'DELETE',
    headers: { Authorization: 'Bearer tok' },
  }));
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
});

test('deletion during an in-progress game explains how to proceed', async () => {
  useAuthStore.setState({ token: 'tok', isAuthenticated: true, hasHydrated: true });
  global.fetch = jest.fn().mockResolvedValue({
    ok: false, status: 409, json: async () => ({ message: 'in game' }),
  }) as unknown as typeof fetch;

  render(<PrivacyPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Delete my data' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, delete my data' }));

  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Finish or leave that game'));
  expect(useAuthStore.getState().isAuthenticated).toBe(true);
});
