import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ChatbotThrottle } from '../../common/decorators/chatbot-throttle.decorator';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { extractRequestContext } from '../auth/auth.utils';
import { ChatbotService } from './chatbot.service';
import { CreateConversationDto } from './dto/create-conversation.dto';
import {
  ChatConversationResponseDto,
  ConfirmActionResponseDto,
} from './dto/message-response.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { UpdateConversationDto } from './dto/update-conversation.dto';

@ApiTags('chatbot')
@ApiBearerAuth('access-token')
@Controller('chatbot')
export class ChatbotController {
  constructor(private readonly chatbot: ChatbotService) {}

  @Post('conversations')
  @ApiOperation({ summary: 'Create a chatbot conversation.' })
  createConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateConversationDto,
  ): Promise<ChatConversationResponseDto> {
    return this.chatbot.createConversation(user.id, dto);
  }

  @Get('conversations')
  @ApiOperation({ summary: 'List chatbot conversations.' })
  listConversations(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ChatConversationResponseDto[]> {
    return this.chatbot.listConversations(user.id);
  }

  @Post('conversations/:id/messages')
  @ChatbotThrottle()
  @ApiOperation({ summary: 'Send a message to the assistant.' })
  sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ): Promise<ChatConversationResponseDto> {
    return this.chatbot.sendMessage(user.id, id, dto);
  }

  @Post('conversations/:id/regenerate')
  @ChatbotThrottle()
  @ApiOperation({ summary: 'Regenerate the last assistant response.' })
  regenerateLastMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ChatConversationResponseDto> {
    return this.chatbot.regenerateLastMessage(user.id, id);
  }

  @Post('messages/:messageId/confirm-action')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm a proposed action and execute it.' })
  confirmAction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('messageId') messageId: string,
    @Req() request: Request,
  ): Promise<ConfirmActionResponseDto> {
    return this.chatbot.confirmAction(
      user.id,
      messageId,
      extractRequestContext(request),
    );
  }

  @Post('messages/:messageId/reject-action')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a proposed action without executing it.' })
  rejectAction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('messageId') messageId: string,
    @Req() request: Request,
  ): Promise<ConfirmActionResponseDto> {
    return this.chatbot.rejectAction(
      user.id,
      messageId,
      extractRequestContext(request),
    );
  }

  @Patch('messages/:messageId/flag')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Flag a message as inappropriate/incorrect.' })
  async flagMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('messageId') messageId: string,
  ): Promise<{ flagged: boolean; messageId: string }> {
    return this.chatbot.flagMessage(user.id, messageId);
  }

  @Patch('conversations/:id')
  @ApiOperation({ summary: 'Update a conversation (rename title).' })
  async updateConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateConversationDto,
  ): Promise<ChatConversationResponseDto> {
    return this.chatbot.updateConversation(user.id, id, dto);
  }

  @Delete('conversations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a chatbot conversation.' })
  async deleteConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() request: Request,
  ): Promise<void> {
    await this.chatbot.deleteConversation(
      user.id,
      id,
      extractRequestContext(request),
    );
  }

}
