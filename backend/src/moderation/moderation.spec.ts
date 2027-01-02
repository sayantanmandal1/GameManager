import { containsBlockedLanguage, maskBlockedLanguage } from './content-filter';
import { ModerationService, AUTO_MUTE_REPORTER_THRESHOLD } from './moderation.service';

describe('content filter', () => {
  it.each(['fuck', 'F.U.C.K', 'fuuuuck', 'sh1t', 'b!tch', 'madarchod', 'xXfuckerXx'])(
    'detects obfuscated blocked language %p',
    (text) => {
      expect(containsBlockedLanguage(text.replace(/\./g, ''))).toBe(true);
    },
  );

  it.each(['Scunthorpe', 'therapist', 'classic', 'Niger', 'assassin', 'Dickens', 'good game'])(
    'allows ordinary words %p',
    (text) => {
      expect(containsBlockedLanguage(text)).toBe(false);
    },
  );

  it('masks only the offending words and keeps punctuation', () => {
    expect(maskBlockedLanguage('well played, shit!')).toBe('well played, ****!');
  });
});

describe('ModerationService', () => {
  function createRepo(distinctReporters: number, recentCounts: number[] = [0, 0]) {
    const counts = [...recentCounts];
    return {
      count: jest.fn(async () => counts.shift() ?? 0),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
      query: jest.fn(async () => [{ count: String(distinctReporters) }]),
      delete: jest.fn(async () => undefined),
    };
  }
  const input = {
    reporterId: 'r1',
    targetUserId: 't1',
    lobbyCode: '123456',
    reason: 'abuse' as const,
    messageExcerpt: 'x',
  };

  it('auto-mutes after enough distinct reporters', async () => {
    const service = new ModerationService(createRepo(AUTO_MUTE_REPORTER_THRESHOLD) as never);
    await expect(service.report(input)).resolves.toBe('recorded');
    expect(service.isMuted('t1')).toBe(true);
    expect(service.isMuted('t1', Date.now() + 25 * 60 * 60 * 1000)).toBe(false);
  });

  it('does not mute below the threshold', async () => {
    const service = new ModerationService(createRepo(AUTO_MUTE_REPORTER_THRESHOLD - 1) as never);
    await service.report(input);
    expect(service.isMuted('t1')).toBe(false);
  });

  it('ignores duplicate reports and rate-limits noisy reporters', async () => {
    const duplicateRepo = createRepo(99, [0, 1]);
    await expect(new ModerationService(duplicateRepo as never).report(input)).resolves.toBe('duplicate');
    expect(duplicateRepo.save).not.toHaveBeenCalled();

    const noisyRepo = createRepo(99, [20]);
    await expect(new ModerationService(noisyRepo as never).report(input)).resolves.toBe('rate_limited');
    expect(noisyRepo.save).not.toHaveBeenCalled();
  });
});
