import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { LobbyStatus } from '../shared';

function createService(overrides: {
  user?: unknown;
  codes?: string[];
  lobbies?: Record<string, unknown>;
  sockets?: Array<{ data: unknown; emit: jest.Mock; disconnect: jest.Mock }>;
} = {}) {
  const userService = {
    findById: jest.fn().mockResolvedValue(overrides.user === undefined ? { id: 'u1' } : overrides.user),
    deleteById: jest.fn().mockResolvedValue(undefined),
  };
  const lobbyService = {
    getLobby: jest.fn(async (code: string) => overrides.lobbies?.[code] ?? null),
    leaveLobby: jest.fn().mockResolvedValue({ code: 'AAA111', players: [] }),
  };
  const emit = jest.fn();
  const server = {
    fetchSockets: jest.fn().mockResolvedValue(overrides.sockets ?? []),
    to: jest.fn().mockReturnValue({ emit }),
  };
  const lobbyRepo = {
    query: jest.fn(async (sql: string) =>
      sql.startsWith('SELECT') ? (overrides.codes ?? []).map((code) => ({ code })) : undefined,
    ),
  };
  const moderationService = { deleteUserReports: jest.fn().mockResolvedValue(undefined) };
  const service = new AccountService(
    userService as never,
    lobbyService as never,
    { server } as never,
    lobbyRepo as never,
    moderationService as never,
  );
  return { service, userService, lobbyService, server, lobbyRepo, emit, moderationService };
}

describe('AccountService', () => {
  it('refuses deletion while the user is playing an in-progress game', async () => {
    const ctx = createService({
      codes: ['AAA111'],
      lobbies: { AAA111: { status: LobbyStatus.IN_PROGRESS, players: [{ id: 'u1' }] } },
    });

    await expect(ctx.service.deleteAccount('u1')).rejects.toBeInstanceOf(ConflictException);
    expect(ctx.userService.deleteById).not.toHaveBeenCalled();
    expect(ctx.lobbyService.leaveLobby).not.toHaveBeenCalled();
  });

  it('leaves waiting lobbies, disconnects only that user and deletes the user row', async () => {
    const own = { data: { user: { sub: 'u1' } }, emit: jest.fn(), disconnect: jest.fn() };
    const other = { data: { user: { sub: 'u2' } }, emit: jest.fn(), disconnect: jest.fn() };
    const ctx = createService({
      codes: ['AAA111'],
      lobbies: { AAA111: { status: LobbyStatus.WAITING, players: [{ id: 'u1' }, { id: 'u2' }] } },
      sockets: [own, other],
    });

    await ctx.service.deleteAccount('u1');

    expect(own.disconnect).toHaveBeenCalledWith(true);
    expect(other.disconnect).not.toHaveBeenCalled();
    expect(ctx.lobbyService.leaveLobby).toHaveBeenCalledWith('AAA111', 'u1');
    expect(ctx.server.to).toHaveBeenCalledWith('lobby:AAA111');
    expect(ctx.lobbyRepo.query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE lobbies'),
      ['u1', JSON.stringify(['u1']), LobbyStatus.IN_PROGRESS],
    );
    expect(ctx.moderationService.deleteUserReports).toHaveBeenCalledWith('u1');
    expect(ctx.userService.deleteById).toHaveBeenCalledWith('u1');
  });

  it('is a no-op when the user was already removed', async () => {
    const ctx = createService({ user: null });
    await ctx.service.deleteAccount('u1');
    expect(ctx.userService.deleteById).not.toHaveBeenCalled();
  });
});

describe('AccountController', () => {
  const accountService = { deleteAccount: jest.fn().mockResolvedValue(undefined) };
  const jwtService = { verify: jest.fn() };
  const controller = new AccountController(
    accountService as unknown as AccountService,
    jwtService as unknown as JwtService,
  );

  beforeEach(() => jest.clearAllMocks());

  it.each([undefined, '', 'Basic abc', 'Bearer'])('rejects missing or malformed auth %p', async (header) => {
    await expect(controller.deleteAccount(header)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(accountService.deleteAccount).not.toHaveBeenCalled();
  });

  it('rejects invalid tokens', async () => {
    jwtService.verify.mockImplementation(() => {
      throw new Error('bad');
    });
    await expect(controller.deleteAccount('Bearer forged')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(accountService.deleteAccount).not.toHaveBeenCalled();
  });

  it('deletes only the account identified by the verified token', async () => {
    jwtService.verify.mockReturnValue({ sub: 'u1', username: 'Sam' });
    await controller.deleteAccount('Bearer good-token');
    expect(jwtService.verify).toHaveBeenCalledWith('good-token');
    expect(accountService.deleteAccount).toHaveBeenCalledWith('u1');
  });
});
