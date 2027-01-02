import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { UserModule } from '../user/user.module';
import { LobbyModule } from '../lobby/lobby.module';
import { LobbyEntity } from '../lobby/lobby.entity';
import { ModerationModule } from '../moderation/moderation.module';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([LobbyEntity]),
    AuthModule,
    UserModule,
    LobbyModule,
    ModerationModule,
  ],
  controllers: [AccountController],
  providers: [AccountService],
})
export class AccountModule {}
