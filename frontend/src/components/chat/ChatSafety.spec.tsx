import { act, fireEvent, render, screen } from '@testing-library/react';
import { ChatMessageActions, ChatSafetyBar } from './ChatSafety';
import { useBlockStore } from '@/stores/blockStore';
import { getSocket } from '@/lib/socket';
import { LOBBY_EVENTS } from '@/shared';

jest.mock('@/lib/socket', () => ({ getSocket: jest.fn() }));

type Handler = (payload: unknown) => void;

function fakeSocket() {
  const handlers = new Map<string, Handler>();
  const socket = {
    handlers,
    emit: jest.fn(),
    on: jest.fn((event: string, handler: Handler) => handlers.set(event, handler)),
    off: jest.fn(),
    timeout: jest.fn((): unknown => socket),
  };
  return socket;
}

beforeEach(() => useBlockStore.setState({ blocked: {} }));

test('reporting a message sends the reason and shows confirmation from its own ack', () => {
  const socket = fakeSocket();
  (getSocket as jest.Mock).mockReturnValue(socket);
  render(<ChatMessageActions userId="u2" username="Bob" message="rude words" />);

  fireEvent.click(screen.getByRole('button', { name: 'Report' }));
  fireEvent.change(screen.getByLabelText('Reason for reporting Bob'), { target: { value: 'abuse' } });

  expect(socket.emit).toHaveBeenCalledWith(
    LOBBY_EVENTS.CHAT_REPORT,
    { targetUserId: 'u2', reason: 'abuse', message: 'rude words' },
    expect.any(Function),
  );
  const ack = socket.emit.mock.calls[0][2] as (err: Error | null, res?: { ok?: boolean }) => void;
  act(() => ack(null, { ok: true }));
  expect(screen.getByText('Reported')).toBeInTheDocument();
});

test('a timed-out or rejected report offers a retry', () => {
  const socket = fakeSocket();
  (getSocket as jest.Mock).mockReturnValue(socket);
  render(<ChatMessageActions userId="u2" username="Bob" message="x" />);

  fireEvent.click(screen.getByRole('button', { name: 'Report' }));
  fireEvent.change(screen.getByLabelText('Reason for reporting Bob'), { target: { value: 'spam' } });
  const ack = socket.emit.mock.calls[0][2] as (err: Error | null, res?: { ok?: boolean }) => void;
  act(() => ack(new Error('timeout')));
  expect(screen.getByRole('button', { name: 'Report failed, retry' })).toBeInTheDocument();
});

test('blocking a player persists and can be undone', () => {
  (getSocket as jest.Mock).mockReturnValue(fakeSocket());
  render(<><ChatMessageActions userId="u2" username="Bob" message="hi" /><ChatSafetyBar /></>);

  fireEvent.click(screen.getByRole('button', { name: 'Block Bob' }));
  expect(useBlockStore.getState().blocked).toEqual({ u2: 'Bob' });
  expect(screen.getByText(/1 blocked player hidden/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Unblock all' }));
  expect(useBlockStore.getState().blocked).toEqual({});
});

test('muted players see why their messages are not sent', () => {
  const socket = fakeSocket();
  (getSocket as jest.Mock).mockReturnValue(socket);
  render(<ChatSafetyBar />);

  act(() => socket.handlers.get(LOBBY_EVENTS.ERROR)!({ code: 'CHAT_MUTED', message: 'Chat is temporarily disabled.' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Chat is temporarily disabled.');
});
