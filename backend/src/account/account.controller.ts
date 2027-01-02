import {
  Controller,
  Delete,
  Headers,
  HttpCode,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { JwtPayload } from '../auth/ws-jwt.guard';
import { AccountService } from './account.service';

@Controller('account')
export class AccountController {
  constructor(
    private readonly accountService: AccountService,
    private readonly jwtService: JwtService,
  ) {}

  @Delete()
  @HttpCode(204)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async deleteAccount(@Headers('authorization') authorization?: string): Promise<void> {
    const match = /^Bearer\s+(\S+)$/i.exec(authorization ?? '');
    if (!match) throw new UnauthorizedException();

    let payload: JwtPayload;
    try {
      payload = this.jwtService.verify<JwtPayload>(match[1]);
    } catch {
      throw new UnauthorizedException();
    }
    if (typeof payload?.sub !== 'string' || !payload.sub) {
      throw new UnauthorizedException();
    }

    await this.accountService.deleteAccount(payload.sub);
  }
}
