import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ChatMessageRole } from '@prisma/client';

export class ProposedActionDto {
  @ApiProperty()
  actionId!: string;

  @ApiProperty({ description: 'The tool name that was called.' })
  toolName!: string;

  @ApiProperty({ type: Object, description: 'Arguments for the tool call.' })
  arguments!: Record<string, unknown>;

  @ApiProperty({ description: 'Human-readable summary of the proposed action.' })
  summary!: string;
}

export class ChatMessageResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ChatMessageRole })
  role!: ChatMessageRole;

  @ApiProperty()
  content!: string;

  @ApiProperty()
  flagged!: boolean;

  @ApiPropertyOptional({ type: Object })
  metadata?: unknown;

  @ApiPropertyOptional({ type: ProposedActionDto })
  proposedAction?: ProposedActionDto;

  @ApiProperty()
  createdAt!: string;
}

export class ConfirmActionResponseDto {
  @ApiProperty()
  actionId!: string;

  @ApiProperty()
  toolName!: string;

  @ApiProperty()
  status!: 'confirmed' | 'rejected';

  @ApiPropertyOptional({ type: Object })
  result?: unknown;
}

export class ChatConversationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ nullable: true })
  title?: string | null;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;

  @ApiProperty({ type: ChatMessageResponseDto, isArray: true })
  messages!: ChatMessageResponseDto[];
}
