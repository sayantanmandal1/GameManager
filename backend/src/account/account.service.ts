import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LobbyEntity } from '../lobby/lobby.entity';
import { LobbyService } from '../lobby/lobby.service';
import { LobbyGateway } from '../lobby/lobby.gateway';
import { UserService } from '../user/user.service';
import { ModerationService } from '../moderation/moderation.service';
import { AUTH_EVENTS, LOBBY_EVENTS, LobbyStatus } from '../shared';

export const ACCOUNT_IN_ACTIVE_GAME = 'account_in_active_game';

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly userService: UserService,
    private readonly lobbyService: LobbyService,
    private readonly lobbyGateway: LobbyGateway,
    @InjectRepository(LobbyEntity)
    private readonly lobbyRepo: Repository<LobbyEntity>,
    private readonly moderationService: ModerationService,
  ) {}

  /**
   * Deletes a guest account and its lobby memberships.
   * SECURITY_NOTE: players in an in-progress match must finish or leave it
   * first, so deletion never corrupts a shared game for other players.
   */
  async deleteAccount(userId: string): Promise<void> {
    const user = await this.userService.findById(userId);
    if (!user) return;

    const lobbyCodes = await this.findOpenLobbyCodes(userId);
    for (const code of lobbyCodes) {
      const lobby = await this.lobbyService.getLobby(code);
      if (
        lobby?.status === LobbyStatus.IN_PROGRESS &&
        lobby.players.some((player) => player.id === userId)
      ) {
        throw new ConflictException({
          code: ACCOUNT_IN_ACTIVE_GAME,
          message: 'Finish or leave your current game before deleting your data.',
        });
      }
    }

    await this.disconnectUserSockets(userId);

    for (const code of lobbyCodes) {
      const lobby = await this.lobbyService.leaveLobby(code, userId);
      if (lobby) {
        this.lobbyGateway.server?.to(`lobby:${code}`).emit(LOBBY_EVENTS.STATE, { lobby });
      }
    }

    await this.lobbyRepo.query(
      `UPDATE lobbies SET "playerIds" = "playerIds" - $1::text
       WHERE "playerIds" @> $2::jsonb AND status <> $3`,
      [userId, JSON.stringify([userId]), LobbyStatus.IN_PROGRESS],
    );
    await this.moderationService.deleteUserReports(userId);
    await this.userService.deleteById(userId);
    this.logger.log('Deleted a guest account on user request');
  }

  private async findOpenLobbyCodes(userId: string): Promise<string[]> {
    const rows: Array<{ code: string }> = await this.lobbyRepo.query(
      `SELECT code FROM lobbies WHERE "playerIds" @> $1::jsonb AND status <> $2`,
      [JSON.stringify([userId]), LobbyStatus.FINISHED],
    );
    return rows.map((row) => row.code);
  }

  private async disconnectUserSockets(userId: string): Promise<void> {
    const server = this.lobbyGateway.server;
    if (!server) return;
    const sockets = await server.fetchSockets();
    for (const socket of sockets) {
      if (socket.data?.user?.sub !== userId) continue;
      socket.emit(AUTH_EVENTS.SESSION_INVALID, { reason: 'account_deleted' });
      socket.disconnect(true);
    }
  }
}
