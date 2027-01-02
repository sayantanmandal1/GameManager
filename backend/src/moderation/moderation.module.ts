import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatReportEntity } from './chat-report.entity';
import { ModerationService } from './moderation.service';

@Module({
  imports: [TypeOrmModule.forFeature([ChatReportEntity])],
  providers: [ModerationService],
  exports: [ModerationService],
})
export class ModerationModule {}
