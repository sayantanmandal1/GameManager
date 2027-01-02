import { Module } from '@nestjs/common';
import { VoiceGateway } from './voice.gateway';
import { AuthModule } from '../auth/auth.module';
import { LobbyModule } from '../lobby/lobby.module';
import { GameModule } from '../game/game.module';

@Module({
  imports: [AuthModule, LobbyModule, GameModule],
  providers: [VoiceGateway],
})
export class VoiceModule {}
