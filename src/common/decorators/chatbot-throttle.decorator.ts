import { applyDecorators, SetMetadata } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { CHATBOT_THROTTLER, CHATBOT_THROTTLE_METADATA_KEY } from '../constants';

export function ChatbotThrottle() {
  return applyDecorators(
    SetMetadata(CHATBOT_THROTTLE_METADATA_KEY, true),
    SkipThrottle({ default: true }),
    Throttle({ [CHATBOT_THROTTLER]: {} }),
  );
}
