import { describe, expect, it } from 'vitest';
import { mapJobToReportStatus } from '../job-service';

describe('mapJobToReportStatus', () => {
  it('maps PAUSED and UNCONFIRMED results to reviewing', () => {
    expect(mapJobToReportStatus('PAUSED')).toBe('reviewing');
    expect(
      mapJobToReportStatus('FAILED', [
        {
          platform: 'csdn',
          accountId: 'a1',
          status: 'UNCONFIRMED',
          updatedAt: Date.now(),
        },
      ]),
    ).toBe('reviewing');
    expect(
      mapJobToReportStatus('DONE', [
        {
          platform: 'juejin',
          accountId: 'a1',
          status: 'REVIEWING',
          updatedAt: Date.now(),
        },
      ]),
    ).toBe('reviewing');
  });

  it('maps terminal success and failure correctly', () => {
    expect(mapJobToReportStatus('SUCCESS')).toBe('success');
    expect(mapJobToReportStatus('FAILED')).toBe('failed');
    expect(
      mapJobToReportStatus('DONE', [
        {
          platform: 'csdn',
          accountId: 'a1',
          status: 'PUBLISHED',
          updatedAt: Date.now(),
        },
      ]),
    ).toBe('success');
    expect(
      mapJobToReportStatus('DONE', [
        {
          platform: 'csdn',
          accountId: 'a1',
          status: 'FAILED',
          updatedAt: Date.now(),
        },
      ]),
    ).toBe('failed');
  });
});
