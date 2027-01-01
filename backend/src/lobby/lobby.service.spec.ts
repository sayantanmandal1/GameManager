import { LobbyService } from './lobby.service';
import { LobbyEntity } from './lobby.entity';
import { UserService } from '../user/user.service';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { CacheClient } from '../cache/cache.module';
import {
  LobbyStatus,
  GameType,
  Lobby,
  GAME_CONSTANTS,
  TicTacToeMode,
} from '../shared';

describe('LobbyService', () => {
  let service: LobbyService;
  let mockLobbyRepo: Partial<Record<keyof Repository<LobbyEntity>, jest.Mock>>;
  let mockRedis: Partial<Record<'get' | 'set' | 'del', jest.Mock>>;
  let mockUserService: Partial<Record<keyof UserService, jest.Mock>>;
  let mockConfigService: Partial<Record<keyof ConfigService, jest.Mock>>;

  const fakeUser = {
    id: 'user1',
    username: 'Alice',
    avatar: '🦊',
    createdAt: new Date(),
    lastActiveAt: new Date(),
  };

  beforeEach(() => {
    mockLobbyRepo = {
      create: jest.fn().mockImplementation((data) => ({ ...data })),
      save: jest.fn().mockImplementation((data) => Promise.resolve({ ...data, id: 'lobby1' })),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    mockRedis = {
      get: jest.fn(),
      set: jest.fn().mockResolvedValue('OK'),
      del: jest.fn().mockResolvedValue(1),
    };
    mockUserService = {
      findById: jest.fn(),
      createGuest: jest.fn(),
      updateLastActive: jest.fn(),
    };
    mockConfigService = {
      get: jest.fn().mockReturnValue(GAME_CONSTANTS.LOBBY_TTL_SECONDS),
    };

    service = new LobbyService(
      mockLobbyRepo as unknown as Repository<LobbyEntity>,
      mockRedis as unknown as CacheClient,
      mockUserService as unknown as UserService,
      mockConfigService as unknown as ConfigService,
    );
  });

  describe('createLobby', () => {
    it('should create a lobby and persist to Redis and DB', async () => {
      mockUserService.findById!.mockResolvedValue(fakeUser);

      const lobby = await service.createLobby('user1', GameType.BINGO);

      expect(lobby.code).toBeDefined();
      expect(lobby.code).toHaveLength(6);
      expect(lobby.hostId).toBe('user1');
      expect(lobby.gameType).toBe(GameType.BINGO);
      expect(lobby.players).toHaveLength(1);
      expect(lobby.players[0].isHost).toBe(true);
      expect(lobby.status).toBe(LobbyStatus.WAITING);
      expect(mockLobbyRepo.save).toHaveBeenCalled();
      expect(mockRedis.set).toHaveBeenCalled();
    });

    it('should throw if user not found', async () => {
      mockUserService.findById!.mockResolvedValue(null);
      await expect(service.createLobby('nonexistent', GameType.BINGO)).rejects.toThrow('User not found');
    });

    it('forces Tic Tac Toe to two seats and persists its allow-listed mode', async () => {
      mockUserService.findById!.mockResolvedValue(fakeUser);

      const lobby = await service.createLobby(
        'user1',
        GameType.TICTACTOE,
        99,
        null,
        null,
        TicTacToeMode.LIMITED,
      );

      expect(lobby.maxPlayers).toBe(2);
      expect(lobby.tictactoeMode).toBe(TicTacToeMode.LIMITED);
      expect(mockLobbyRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          maxPlayers: 2,
          tictactoeMode: TicTacToeMode.LIMITED,
        }),
      );
    });

    it('rejects a forged Tic Tac Toe mode', async () => {
      mockUserService.findById!.mockResolvedValue(fakeUser);

      await expect(
        service.createLobby(
          'user1',
          GameType.TICTACTOE,
          2,
          null,
          null,
          'anything' as TicTacToeMode,
        ),
      ).rejects.toThrow('invalid_tictactoe_mode');
    });

    it('caps legacy Ludo rooms at four seats', async () => {
      mockUserService.findById!.mockResolvedValue(fakeUser);
      const lobby = await service.createLobby('user1', GameType.LUDO, 8);
      expect(lobby.maxPlayers).toBe(4);
    });

    it('uses official UNO Flip and No Mercy player capacities', async () => {
      const rules = (mode: 'flip' | 'noMercy') => ({
        mode,
        targetScore: null,
        stacking: false,
        drawToMatch: false,
        jumpIn: false,
        sevenZero: false,
        forcePlay: false,
        noBluffing: false,
      });
      mockUserService.findById!.mockResolvedValue(fakeUser);
      const flip = await service.createLobby(
        'user1', GameType.UNO, 4, null, rules('flip'),
      );
      expect(flip.maxPlayers).toBe(10);

      mockUserService.findById!.mockResolvedValue(fakeUser);
      const noMercy = await service.createLobby(
        'user1', GameType.UNO, 10, null, rules('noMercy'),
      );
      expect(noMercy.maxPlayers).toBe(6);
    });

    it('derives distinct capacity and persists the validated game key', async () => {
      mockUserService.findById!.mockResolvedValue(fakeUser);

      const lobby = await service.createLobby(
        'user1',
        GameType.DISTINCT,
        99,
        null,
        null,
        null,
        'reversi',
      );

      expect(lobby).toMatchObject({ gameType: GameType.DISTINCT, gameKey: 'reversi', maxPlayers: 2 });
      expect(mockLobbyRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ gameKey: 'reversi', maxPlayers: 2 }),
      );
    });

    it('rejects unknown and mismatched distinct selections', async () => {
      mockUserService.findById!.mockResolvedValue(fakeUser);

      await expect(
        service.createLobby(
          'user1',
          GameType.DISTINCT,
          2,
          null,
          null,
          null,
          'unknown' as never,
        ),
      ).rejects.toThrow('invalid_game_key');
      await expect(
        service.createLobby(
          'user1',
          GameType.BINGO,
          2,
          null,
          null,
          null,
          'reversi',
        ),
      ).rejects.toThrow('mismatched_game_key');
      await expect(
        service.createLobby('user1', 'forged' as GameType),
      ).rejects.toThrow('invalid_game_type');
    });
  });

  describe('getLobby', () => {
    it('should return a lobby from Redis cache', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      const lobby = await service.getLobby('123456');
      expect(lobby).toBeTruthy();
      expect(lobby!.code).toBe('123456');
    });

    it('should return null when not in cache', async () => {
      mockRedis.get!.mockResolvedValue(null);
      const lobby = await service.getLobby('000000');
      expect(lobby).toBeNull();
    });
  });

  describe('joinLobby', () => {
    it('should add a player to the lobby', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [{ id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() }],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));
      mockUserService.findById!.mockResolvedValue({
        id: 'user2',
        username: 'Bob',
        avatar: '🐱',
        createdAt: new Date(),
        lastActiveAt: new Date(),
      });

      const result = await service.joinLobby('123456', 'user2');
      expect(result.players).toHaveLength(2);
      expect(result.players[1].id).toBe('user2');
    });

    it('should return current lobby if player is already in it (reconnect)', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [{ id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() }],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      const result = await service.joinLobby('123456', 'user1');
      expect(result.players).toHaveLength(1); // No duplicate
    });

    it('should throw if lobby not found', async () => {
      mockRedis.get!.mockResolvedValue(null);
      await expect(service.joinLobby('000000', 'user1')).rejects.toThrow('Lobby not found');
    });

    it('should throw if lobby is in progress', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [{ id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() }],
        status: LobbyStatus.IN_PROGRESS,
        maxPlayers: 8,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      await expect(service.joinLobby('123456', 'user2')).rejects.toThrow('Game already in progress');
    });

    it('should throw if lobby is full', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [
          { id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() },
          { id: 'user2', username: 'Bob', avatar: '🐱', isReady: false, isHost: false, joinedAt: new Date() },
        ],
        status: LobbyStatus.WAITING,
        maxPlayers: 2,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      await expect(service.joinLobby('123456', 'user3')).rejects.toThrow('Lobby is full');
    });
  });

  describe('leaveLobby', () => {
    it('should remove a player from the lobby', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [
          { id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() },
          { id: 'user2', username: 'Bob', avatar: '🐱', isReady: false, isHost: false, joinedAt: new Date() },
        ],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      const result = await service.leaveLobby('123456', 'user2');
      expect(result).toBeTruthy();
      expect(result!.players).toHaveLength(1);
    });

    it('should delete lobby and return null when last player leaves', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [
          { id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() },
        ],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      const result = await service.leaveLobby('123456', 'user1');
      expect(result).toBeNull();
      expect(mockRedis.del).toHaveBeenCalledWith('lobby:123456');
    });

    it('should transfer host when host leaves', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [
          { id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() },
          { id: 'user2', username: 'Bob', avatar: '🐱', isReady: false, isHost: false, joinedAt: new Date() },
        ],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      const result = await service.leaveLobby('123456', 'user1');
      expect(result).toBeTruthy();
      expect(result!.hostId).toBe('user2');
      expect(result!.players[0].isHost).toBe(true);
    });

    it('transfers host to a human when a bot is first in the remaining seats', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.DISTINCT,
        gameKey: 'monopoly',
        players: [
          { id: 'user1', username: 'Alice', avatar: 'A', isReady: false, isHost: true, joinedAt: new Date() },
          { id: 'bot-seat', username: 'Bot 1', avatar: 'B', isReady: true, isHost: false, isBot: true, joinedAt: new Date() },
          { id: 'user2', username: 'Bob', avatar: 'C', isReady: true, isHost: false, joinedAt: new Date() },
        ],
        status: LobbyStatus.WAITING,
        maxPlayers: 4,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      const result = await service.leaveLobby('123456', 'user1');

      expect(result?.hostId).toBe('user2');
      expect(result?.players.find((player) => player.id === 'user2')?.isHost).toBe(true);
    });

    it('dissolves a lobby when its last human leaves bots behind', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.DISTINCT,
        gameKey: 'monopoly',
        players: [
          { id: 'user1', username: 'Alice', avatar: 'A', isReady: false, isHost: true, joinedAt: new Date() },
          { id: 'bot-seat', username: 'Bot 1', avatar: 'B', isReady: true, isHost: false, isBot: true, joinedAt: new Date() },
        ],
        status: LobbyStatus.WAITING,
        maxPlayers: 4,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      await expect(service.leaveLobby('123456', 'user1')).resolves.toBeNull();
      expect(mockRedis.del).toHaveBeenCalledWith('lobby:123456');
      expect(mockLobbyRepo.update).toHaveBeenCalledWith(
        { code: '123456' },
        { status: LobbyStatus.FINISHED },
      );
    });
  });

  describe('removePlayer', () => {
    const waitingLobby = (): Lobby => ({
      id: 'lobby1',
      code: '123456',
      hostId: 'user1',
      gameType: GameType.BINGO,
      players: [
        { id: 'user1', username: 'Alice', avatar: 'A', isReady: false, isHost: true, joinedAt: new Date() },
        { id: 'user2', username: 'Bob', avatar: 'B', isReady: true, isHost: false, joinedAt: new Date() },
      ],
      status: LobbyStatus.WAITING,
      maxPlayers: 8,
      createdAt: new Date(),
    });

    it('lets the host remove another waiting-room member and persists membership', async () => {
      mockRedis.get!.mockResolvedValue(JSON.stringify(waitingLobby()));

      const result = await service.removePlayer('123456', 'user1', 'user2');

      expect(result.players.map((player) => player.id)).toEqual(['user1']);
      expect(mockLobbyRepo.update).toHaveBeenCalledWith(
        { code: '123456' },
        { playerIds: ['user1'] },
      );
      expect(mockRedis.set).toHaveBeenCalled();
    });

    it('rejects non-host, self, unknown, and in-progress removals', async () => {
      mockRedis.get!.mockResolvedValue(JSON.stringify(waitingLobby()));
      await expect(service.removePlayer('123456', 'user2', 'user1'))
        .rejects.toThrow('Only the host can remove players');

      mockRedis.get!.mockResolvedValue(JSON.stringify(waitingLobby()));
      await expect(service.removePlayer('123456', 'user1', 'user1'))
        .rejects.toThrow('The host cannot remove themselves');

      mockRedis.get!.mockResolvedValue(JSON.stringify(waitingLobby()));
      await expect(service.removePlayer('123456', 'user1', 'missing'))
        .rejects.toThrow('Player not found');

      const activeLobby = waitingLobby();
      activeLobby.status = LobbyStatus.IN_PROGRESS;
      mockRedis.get!.mockResolvedValue(JSON.stringify(activeLobby));
      await expect(service.removePlayer('123456', 'user1', 'user2'))
        .rejects.toThrow('Players cannot be removed after the game starts');
    });
  });

  describe('addBot', () => {
    const monopolyLobby = (): Lobby => ({
      id: 'lobby1',
      code: '123456',
      hostId: 'user1',
      gameType: GameType.DISTINCT,
      gameKey: 'monopoly',
      players: [
        { id: 'user1', username: 'Alice', avatar: 'A', isReady: false, isHost: true, joinedAt: new Date() },
        { id: 'user2', username: 'Bob', avatar: 'B', isReady: true, isHost: false, joinedAt: new Date() },
      ],
      status: LobbyStatus.WAITING,
      maxPlayers: 4,
      createdAt: new Date(),
    });

    it('allows only the host to add a Monopoly bot and persists playerIds', async () => {
      const lobby = monopolyLobby();
      mockRedis.get!.mockResolvedValue(JSON.stringify(lobby));

      const result = await service.addBot('123456', 'user1');

      const bot = result.players.find((player) => player.isBot);
      expect(bot).toMatchObject({
        isBot: true,
        isReady: true,
        isHost: false,
        team: null,
        avatar: '🤖',
      });
      expect(bot?.id.startsWith('bot-')).toBe(true);
      expect(bot?.username).toBe('Bot 1');
      expect(mockLobbyRepo.update).toHaveBeenCalledWith(
        { code: '123456' },
        { playerIds: result.players.map((player) => player.id) },
      );
    });

    it('numbers bots deterministically from existing seats', async () => {
      const lobby = monopolyLobby();
      lobby.players.push({
        id: 'bot-fixed',
        username: 'Bot 1',
        avatar: '🤖',
        isBot: true,
        isReady: true,
        isHost: false,
        team: null,
        joinedAt: new Date(),
      });
      mockRedis.get!.mockResolvedValue(JSON.stringify(lobby));

      const result = await service.addBot('123456', 'user1');

      expect(result.players.at(-1)?.username).toBe('Bot 2');
    });

    it('serializes concurrent bot additions without losing a seat', async () => {
      let storedLobby = JSON.stringify(monopolyLobby());
      mockRedis.get!.mockImplementation(async () => storedLobby);
      mockRedis.set!.mockImplementation(async (_key, value) => {
        storedLobby = value as string;
        return 'OK';
      });

      await Promise.all([
        service.addBot('123456', 'user1'),
        service.addBot('123456', 'user1'),
      ]);

      const persisted = JSON.parse(storedLobby) as Lobby;
      expect(persisted.players).toHaveLength(4);
      expect(persisted.players.filter((player) => player.isBot).map((player) => player.username))
        .toEqual(['Bot 1', 'Bot 2']);
    });

    it('rechecks bot authorization after a queued host departure', async () => {
      const lobby = monopolyLobby();
      let storedLobby = JSON.stringify(lobby);
      mockRedis.get!.mockImplementation(async () => storedLobby);
      mockRedis.set!.mockImplementation(async (_key, value) => {
        storedLobby = value as string;
        return 'OK';
      });

      const departure = service.leaveLobby('123456', 'user1');
      const staleHostAddition = service.addBot('123456', 'user1');

      await expect(departure).resolves.toMatchObject({ hostId: 'user2' });
      await expect(staleHostAddition).rejects.toThrow('only_host');
    });

    it('rejects non-host callers, non-monopoly lobbies, in-progress lobbies, and full rooms', async () => {
      const lobby = monopolyLobby();

      mockRedis.get!.mockResolvedValueOnce(JSON.stringify(lobby));
      await expect(service.addBot('123456', 'user2')).rejects.toThrow('only_host');

      const nonMonopoly = { ...lobby, gameKey: 'reversi' as const };
      mockRedis.get!.mockResolvedValueOnce(JSON.stringify(nonMonopoly));
      await expect(service.addBot('123456', 'user1')).rejects.toThrow('bots_not_supported');

      const tennis = { ...lobby, gameKey: 'tennis' as const, maxPlayers: 2, players: [lobby.players[0]] };
      mockRedis.get!.mockResolvedValueOnce(JSON.stringify(tennis));
      await expect(service.addBot('123456', 'user1')).resolves.toMatchObject({
        players: expect.arrayContaining([expect.objectContaining({ isBot: true })]),
      });

      const inProgress = { ...lobby, status: LobbyStatus.IN_PROGRESS };
      mockRedis.get!.mockResolvedValueOnce(JSON.stringify(inProgress));
      await expect(service.addBot('123456', 'user1')).rejects.toThrow('invalid_lobby_state');

      const full = monopolyLobby();
      full.players.push(
        { id: 'u3', username: 'Cara', avatar: 'C', isReady: true, isHost: false, joinedAt: new Date() },
        { id: 'u4', username: 'Dev', avatar: 'D', isReady: true, isHost: false, joinedAt: new Date() },
      );
      mockRedis.get!.mockResolvedValueOnce(JSON.stringify(full));
      await expect(service.addBot('123456', 'user1')).rejects.toThrow('lobby_full');
    });

    it('removes a bot seat through the existing removePlayer flow', async () => {
      const lobby = monopolyLobby();
      lobby.players.push({
        id: 'bot-seat',
        username: 'Bot 1',
        avatar: '🤖',
        isBot: true,
        isReady: true,
        isHost: false,
        team: null,
        joinedAt: new Date(),
      });
      mockRedis.get!.mockResolvedValue(JSON.stringify(lobby));

      const result = await service.removePlayer('123456', 'user1', 'bot-seat');

      expect(result.players.some((player) => player.id === 'bot-seat')).toBe(false);
    });
  });

  describe('setReady', () => {
    it('should toggle a player ready status', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [
          { id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() },
          { id: 'user2', username: 'Bob', avatar: '🐱', isReady: false, isHost: false, joinedAt: new Date() },
        ],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      const result = await service.setReady('123456', 'user2', true);
      expect(result.players.find((p) => p.id === 'user2')?.isReady).toBe(true);
    });

    it('should throw if player not in lobby', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [{ id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() }],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      await expect(service.setReady('123456', 'user99', true)).rejects.toThrow('Not in lobby');
    });
  });

  describe('partnership teams', () => {
    const partnershipLobby = (): Lobby => ({
      id: 'lobby1',
      code: '123456',
      hostId: 'user1',
      gameType: GameType.DISTINCT,
      gameKey: 'contract-bridge',
      players: [
        { id: 'user1', username: 'Alice', avatar: 'A', isReady: false, isHost: true, team: null, joinedAt: new Date() },
        { id: 'user2', username: 'Bob', avatar: 'B', isReady: true, isHost: false, team: 0, joinedAt: new Date() },
        { id: 'user3', username: 'Cara', avatar: 'C', isReady: true, isHost: false, team: 1, joinedAt: new Date() },
        { id: 'user4', username: 'Dev', avatar: 'D', isReady: true, isHost: false, team: 1, joinedAt: new Date() },
      ],
      status: LobbyStatus.WAITING,
      maxPlayers: 4,
      createdAt: new Date(),
    });

    it('lets a member choose an available team and clears readiness', async () => {
      const lobby = partnershipLobby();
      mockRedis.get!.mockResolvedValue(JSON.stringify(lobby));

      const result = await service.setTeam('123456', 'user1', 0);

      expect(result.players.find((player) => player.id === 'user1')).toMatchObject({
        team: 0,
        isReady: false,
      });
      expect(mockRedis.set).toHaveBeenCalled();
    });

    it('rejects full, forged, and non-partnership team changes', async () => {
      const full = partnershipLobby();
      full.players[0].team = 0;
      mockRedis.get!.mockResolvedValueOnce(JSON.stringify(full));
      await expect(service.setTeam('123456', 'user3', 0)).rejects.toThrow('That team is full');

      mockRedis.get!.mockResolvedValueOnce(JSON.stringify(partnershipLobby()));
      await expect(service.setTeam('123456', 'user1', 2 as never)).rejects.toThrow('Invalid team');

      const individual = { ...partnershipLobby(), gameKey: 'hearts' as const };
      mockRedis.get!.mockResolvedValueOnce(JSON.stringify(individual));
      await expect(service.setTeam('123456', 'user1', 0)).rejects.toThrow('Teams are not enabled');
    });

    it('requires a balanced two-versus-two split before start', () => {
      const lobby = partnershipLobby();
      expect(service.canStartGame(lobby, 'user1')).toEqual({
        ok: false,
        reason: 'Choose two players for each team',
      });

      lobby.players[0].team = 0;
      expect(service.canStartGame(lobby, 'user1')).toEqual({ ok: true });
    });

    it('alternates chosen teams with the host first from either team', () => {
      const lobby = partnershipLobby();
      lobby.players[0].team = 0;

      expect(service.orderPlayersForGame(lobby).map((player) => player.id)).toEqual([
        'user1',
        'user3',
        'user2',
        'user4',
      ]);

      lobby.players[0].team = 1;
      lobby.players[3].team = 0;

      expect(service.orderPlayersForGame(lobby).map((player) => player.id)).toEqual([
        'user1',
        'user2',
        'user3',
        'user4',
      ]);
    });
  });

  describe('canStartGame', () => {
    it('should return ok when host starts with all ready', () => {
      const lobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [
          { id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() },
          { id: 'user2', username: 'Bob', avatar: '🐱', isReady: true, isHost: false, joinedAt: new Date() },
        ],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };

      expect(service.canStartGame(lobby, 'user1')).toEqual({ ok: true });
    });

    it('should reject if not the host', () => {
      const lobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [
          { id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() },
          { id: 'user2', username: 'Bob', avatar: '🐱', isReady: true, isHost: false, joinedAt: new Date() },
        ],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };

      const result = service.canStartGame(lobby, 'user2');
      expect(result.ok).toBe(false);
      expect(result.reason).toContain('host');
    });

    it('should reject with fewer than min players', () => {
      const lobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [
          { id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() },
        ],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };

      const result = service.canStartGame(lobby, 'user1');
      expect(result.ok).toBe(false);
      expect(result.reason).toContain('at least');
    });

    it('should reject when not all players are ready', () => {
      const lobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [
          { id: 'user1', username: 'Alice', avatar: '🦊', isReady: false, isHost: true, joinedAt: new Date() },
          { id: 'user2', username: 'Bob', avatar: '🐱', isReady: false, isHost: false, joinedAt: new Date() },
        ],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };

      const result = service.canStartGame(lobby, 'user1');
      expect(result.ok).toBe(false);
      expect(result.reason).toContain('ready');
    });
  });

  describe('setStatus', () => {
    it('should update lobby status in Redis and DB', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.BINGO,
        players: [],
        status: LobbyStatus.WAITING,
        maxPlayers: 8,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      await service.setStatus('123456', LobbyStatus.IN_PROGRESS);

      expect(mockRedis.set).toHaveBeenCalled();
      expect(mockLobbyRepo.update).toHaveBeenCalledWith(
        { code: '123456' },
        { status: LobbyStatus.IN_PROGRESS },
      );
    });
  });

  describe('resetForNewGame', () => {
    it('should reset lobby status, keeping bots ready and humans not ready', async () => {
      const fakeLobby: Lobby = {
        id: 'lobby1',
        code: '123456',
        hostId: 'user1',
        gameType: GameType.DISTINCT,
        gameKey: 'monopoly',
        players: [
          { id: 'user1', username: 'Alice', avatar: '🦊', isReady: true, isHost: true, joinedAt: new Date() },
          { id: 'user2', username: 'Bob', avatar: '🐱', isReady: true, isHost: false, joinedAt: new Date() },
          { id: 'bot-seat', username: 'Bot 1', avatar: '🤖', isBot: true, isReady: true, isHost: false, team: null, joinedAt: new Date() },
        ],
        status: LobbyStatus.IN_PROGRESS,
        maxPlayers: 4,
        createdAt: new Date(),
      };
      mockRedis.get!.mockResolvedValue(JSON.stringify(fakeLobby));

      const result = await service.resetForNewGame('123456');
      expect(result).toBeTruthy();
      expect(result!.status).toBe(LobbyStatus.WAITING);
      expect(result!.players.find((player) => player.id === 'user1')?.isReady).toBe(false);
      expect(result!.players.find((player) => player.id === 'user2')?.isReady).toBe(false);
      expect(result!.players.find((player) => player.id === 'bot-seat')?.isReady).toBe(true);
    });
  });

  describe('chess lobbies — timeControl', () => {
    beforeEach(() => {
      mockUserService.findById!.mockResolvedValue(fakeUser);
    });

    it('persists timeControl on a chess lobby and forces maxPlayers=2', async () => {
      const lobby = await service.createLobby('user1', GameType.CHESS, undefined, {
        baseMs: 300_000,
        incrementMs: 2_000,
      });
      expect(lobby.gameType).toBe(GameType.CHESS);
      expect(lobby.maxPlayers).toBe(2);
      expect(lobby.timeControl).toEqual({ baseMs: 300_000, incrementMs: 2_000 });
      const saveArg = mockLobbyRepo.save!.mock.calls[0][0];
      expect(saveArg.timeControl).toEqual({ baseMs: 300_000, incrementMs: 2_000 });
    });

    it('allows null timeControl (untimed chess)', async () => {
      const lobby = await service.createLobby('user1', GameType.CHESS, undefined, null);
      expect(lobby.timeControl).toBeNull();
    });

    it('rejects negative baseMs', async () => {
      await expect(
        service.createLobby('user1', GameType.CHESS, undefined, {
          baseMs: -1,
          incrementMs: 0,
        }),
      ).rejects.toThrow('invalid_time_control');
    });

    it('rejects non-integer incrementMs', async () => {
      await expect(
        service.createLobby('user1', GameType.CHESS, undefined, {
          baseMs: 60_000,
          incrementMs: 1.5,
        }),
      ).rejects.toThrow('invalid_time_control');
    });

    it('ignores timeControl for non-chess game types', async () => {
      const lobby = await service.createLobby('user1', GameType.BINGO, undefined, {
        baseMs: 60_000,
        incrementMs: 0,
      });
      expect(lobby.timeControl).toBeNull();
    });
  });
});
