import { CalendarEventResponseDto } from './calendar-event.dto';
import { DailyNoteResponseDto } from './daily-note.dto';

export class CalendarRangeResponseDto {
  from!: string;
  to!: string;
  events!: CalendarEventResponseDto[];
  notes!: DailyNoteResponseDto[];
}
