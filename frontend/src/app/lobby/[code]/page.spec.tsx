import { render, screen } from '@testing-library/react';
import { GameType, LobbyStatus, LOBBY_EVENTS } from '@/shared';
import LobbyPage from './page';

const mockPush = jest.fn();
const mockListeners = new Map<string, (payload: unknown) => void>();
const mockJoinLobby = jest.fn();
const mockGetLobbyState = jest.fn();
const mockSocket = {
  on: (event: string, handler: (payload: unknown) => void) => mockListeners.set(event, handler),
  off: (event: string) => mockListeners.delete(event),
};

jest.mock('next/navigation', () => ({
  useParams: () => ({ code: '123456' }),
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
}));
jest.mock('@/hooks/useSocket', () => ({
  useSocket: () => ({ isConnected: true, isConnecting: false }),
}));
jest.mock('@/lib/socket', () => ({ getSocket: () => mockSocket }));
jest.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({ isAuthenticated: true, hasHydrated: true, user: { id: 'guest' } }),
}));
jest.mock('@/stores/lobbyStore', () => {
  const store = {
    lobby: null,
    error: 'Lobby not found',
    removedFromLobby: null,
    joinLobby: (...args: unknown[]) => mockJoinLobby(...args),
    initListeners: () => () => undefined,
  };
  return { useLobbyStore: Object.assign(() => store, { getState: () => mockGetLobbyState() }) };
});
jest.mock('@/stores/gameStore', () => ({
  useGameStore: () => ({ initListeners: () => () => undefined, reset: jest.fn() }),
}));
jest.mock('@/stores/ludoStore', () => ({
  useLudoStore: () => ({ initListeners: () => () => undefined, reset: jest.fn() }),
}));

describe('Lobby connection recovery', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockJoinLobby.mockReset();
    mockGetLobbyState.mockReset();
  });

  it('surfaces an expired room instead of leaving guests in a connecting spinner', () => {
    render(<LobbyPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('Lobby not found');
    expect(screen.getByRole('button', { name: 'Retry connection' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to games' })).toHaveAttribute('href', '/games');
  });

  it('opens the correct shared table when a rejoin reports a game already in progress', () => {
    const lobby = { code: '123456', status: LobbyStatus.IN_PROGRESS, gameType: GameType.DISTINCT, gameKey: 'liars-deck' };
    mockJoinLobby.mockImplementation(() => mockListeners.get(LOBBY_EVENTS.STATE)?.({ lobby }));
    mockGetLobbyState.mockReturnValue({ lobby });

    render(<LobbyPage />);
    mockListeners.get(LOBBY_EVENTS.GAME_STARTING)?.({ lobbyCode: lobby.code });
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/games/liars-deck/play/123456');
  });

  it('does not open a different room or guess Bingo from stale lobby state', () => {
    const lobby = { code: '654321', status: LobbyStatus.IN_PROGRESS, gameType: GameType.BINGO };
    mockGetLobbyState.mockReturnValue({ lobby });
    render(<LobbyPage />);
    mockListeners.get(LOBBY_EVENTS.STATE)?.({ lobby });
    mockListeners.get(LOBBY_EVENTS.GAME_STARTING)?.({ lobbyCode: lobby.code });
    mockListeners.get(LOBBY_EVENTS.GAME_STARTING)?.({ lobbyCode: '123456' });
    expect(mockPush).not.toHaveBeenCalled();
  });
});
