import { BadRequestException } from '@nestjs/common';
import { NextFireCalculatorService } from './next-fire-calculator.service';

describe('NextFireCalculatorService', () => {
  const calc = new NextFireCalculatorService();

  describe('nextDailyOccurrenceUtc', () => {
    it('computes the correct UTC instant for a fixed-offset zone (Asia/Kolkata, UTC+5:30)', () => {
      // "from" is 2026-01-15T00:00:00Z = 2026-01-15 05:30 IST. Requesting the
      // next 08:00 IST occurrence should land later the same IST day.
      const from = new Date('2026-01-15T00:00:00.000Z');
      const result = calc.nextDailyOccurrenceUtc('08:00', 'Asia/Kolkata', from);

      // 08:00 IST = 02:30 UTC, same calendar day.
      expect(result.toISOString()).toBe('2026-01-15T02:30:00.000Z');
    });

    it('rolls over to the next day when the local time has already passed today', () => {
      // "from" is 2026-01-15T10:00:00Z = 2026-01-15 15:30 IST — past 08:00 IST.
      const from = new Date('2026-01-15T10:00:00.000Z');
      const result = calc.nextDailyOccurrenceUtc('08:00', 'Asia/Kolkata', from);

      expect(result.toISOString()).toBe('2026-01-16T02:30:00.000Z');
    });

    it('is correct across a DST spring-forward transition (America/New_York)', () => {
      // US DST began 2026-03-08 02:00 EST -> 03:00 EDT. Asking for the next
      // 09:00 local occurrence from just before the transition should still
      // land on 09:00 local time post-transition, i.e. 13:00 UTC (EDT = UTC-4),
      // not 14:00 UTC (which a naive fixed-offset calculation would produce).
      const from = new Date('2026-03-08T05:00:00.000Z'); // 2026-03-08 00:00 EST
      const result = calc.nextDailyOccurrenceUtc(
        '09:00',
        'America/New_York',
        from,
      );
      expect(result.toISOString()).toBe('2026-03-08T13:00:00.000Z');
    });

    it('rejects a malformed local time', () => {
      expect(() =>
        calc.nextDailyOccurrenceUtc('25:00', 'Asia/Kolkata'),
      ).toThrow(BadRequestException);
      expect(() => calc.nextDailyOccurrenceUtc('8:00', 'Asia/Kolkata')).toThrow(
        BadRequestException,
      );
    });

    it('rejects an unrecognized timezone', () => {
      expect(() => calc.nextDailyOccurrenceUtc('08:00', 'Not/AZone')).toThrow(
        BadRequestException,
      );
    });
  });

  describe('isWithinQuietHours', () => {
    it('detects an overnight window that wraps past midnight (22:00-07:00)', () => {
      // 23:30 IST — inside the wrapping window.
      const inWindow = new Date('2026-01-15T18:00:00.000Z'); // 23:30 IST
      expect(
        calc.isWithinQuietHours(inWindow, 'Asia/Kolkata', '22:00', '07:00'),
      ).toBe(true);

      // 08:00 IST — outside the window.
      const outsideWindow = new Date('2026-01-15T02:30:00.000Z'); // 08:00 IST
      expect(
        calc.isWithinQuietHours(
          outsideWindow,
          'Asia/Kolkata',
          '22:00',
          '07:00',
        ),
      ).toBe(false);

      // 03:00 IST — inside the window (after midnight, before end).
      const afterMidnight = new Date('2026-01-14T21:30:00.000Z'); // 03:00 IST
      expect(
        calc.isWithinQuietHours(
          afterMidnight,
          'Asia/Kolkata',
          '22:00',
          '07:00',
        ),
      ).toBe(true);
    });

    it('detects a same-day (non-wrapping) window', () => {
      const inWindow = new Date('2026-01-15T07:30:00.000Z'); // 13:00 IST
      expect(
        calc.isWithinQuietHours(inWindow, 'Asia/Kolkata', '12:00', '14:00'),
      ).toBe(true);

      const outsideWindow = new Date('2026-01-15T10:00:00.000Z'); // 15:30 IST
      expect(
        calc.isWithinQuietHours(
          outsideWindow,
          'Asia/Kolkata',
          '12:00',
          '14:00',
        ),
      ).toBe(false);
    });
  });
});
