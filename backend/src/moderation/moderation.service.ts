import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { ChatReportEntity } from './chat-report.entity';

export const REPORT_REASONS = ['abuse', 'hate', 'sexual', 'spam', 'cheating', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const AUTO_MUTE_REPORTER_THRESHOLD = 3;
export const REPORT_WINDOW_MS = 24 * 60 * 60 * 1000;
export const AUTO_MUTE_DURATION_MS = 24 * 60 * 60 * 1000;
const MAX_REPORTS_PER_REPORTER_PER_WINDOW = 20;

export type ReportResult = 'recorded' | 'duplicate' | 'rate_limited';

@Injectable()
export class ModerationService {
  private readonly logger = new Logger(ModerationService.name);
  private readonly mutedUntil = new Map<string, number>();

  constructor(
    @InjectRepository(ChatReportEntity)
    private readonly reportRepo: Repository<ChatReportEntity>,
  ) {}

  isMuted(userId: string, now = Date.now()): boolean {
    const until = this.mutedUntil.get(userId);
    if (until === undefined) return false;
    if (until <= now) {
      this.mutedUntil.delete(userId);
      return false;
    }
    return true;
  }

  async report(input: {
    reporterId: string;
    targetUserId: string;
    lobbyCode: string;
    reason: ReportReason;
    messageExcerpt?: string | null;
  }): Promise<ReportResult> {
    const since = new Date(Date.now() - REPORT_WINDOW_MS);
    const recentByReporter = await this.reportRepo.count({
      where: { reporterId: input.reporterId, createdAt: MoreThan(since) },
    });
    if (recentByReporter >= MAX_REPORTS_PER_REPORTER_PER_WINDOW) return 'rate_limited';

    const duplicate = await this.reportRepo.count({
      where: {
        reporterId: input.reporterId,
        targetUserId: input.targetUserId,
        createdAt: MoreThan(since),
      },
    });
    if (duplicate > 0) return 'duplicate';

    await this.reportRepo.save(
      this.reportRepo.create({
        reporterId: input.reporterId,
        targetUserId: input.targetUserId,
        lobbyCode: input.lobbyCode,
        reason: input.reason,
        messageExcerpt: input.messageExcerpt?.slice(0, 500) ?? null,
      }),
    );

    const distinctReporters: Array<{ count: string }> = await this.reportRepo.query(
      `SELECT COUNT(DISTINCT "reporterId")::text AS count FROM chat_reports
       WHERE "targetUserId" = $1 AND "createdAt" > $2`,
      [input.targetUserId, since],
    );
    if (Number(distinctReporters[0]?.count ?? 0) >= AUTO_MUTE_REPORTER_THRESHOLD) {
      this.mutedUntil.set(input.targetUserId, Date.now() + AUTO_MUTE_DURATION_MS);
      this.logger.warn('Auto-muted a user after multiple independent chat reports');
    }
    return 'recorded';
  }

  async deleteUserReports(userId: string): Promise<void> {
    this.mutedUntil.delete(userId);
    await this.reportRepo.delete({ reporterId: userId });
    await this.reportRepo.delete({ targetUserId: userId });
  }
}
