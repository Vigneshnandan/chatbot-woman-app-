import { ApiProperty } from '@nestjs/swagger';

/**
 * The one and only error shape the API ever returns.
 * Kept in sync with {@link AllExceptionsFilter}.
 */
export class ErrorEnvelopeDto {
  @ApiProperty({
    example: 'VALIDATION_ERROR',
    description:
      'Stable, machine-readable error code (SCREAMING_SNAKE_CASE). Clients branch on this, never on the message.',
  })
  code!: string;

  @ApiProperty({
    example: 'One or more fields are invalid.',
    description: 'Human-readable, non-localized summary of what went wrong.',
  })
  message!: string;

  @ApiProperty({
    required: false,
    nullable: true,
    description:
      'Optional structured context — e.g. per-field validation errors. Shape varies by code.',
    example: { fields: { email: 'must be a valid email' } },
  })
  details?: unknown;
}

export class ErrorResponseDto {
  @ApiProperty({ type: ErrorEnvelopeDto })
  error!: ErrorEnvelopeDto;

  @ApiProperty({
    example: '2026-07-05T10:15:30.000Z',
    description: 'ISO-8601 UTC timestamp of the failure.',
  })
  timestamp!: string;

  @ApiProperty({
    example: '/api/v1/water/logs',
    description: 'Request path that produced the error.',
  })
  path!: string;

  @ApiProperty({
    example: 'c0a80101-89ab-4def-8123-456789abcdef',
    description: 'Correlation id — quote this when reporting an issue.',
  })
  requestId!: string;
}
