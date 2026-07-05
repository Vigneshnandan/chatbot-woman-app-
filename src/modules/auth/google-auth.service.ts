import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';

export interface GoogleProfile {
  googleId: string;
  email: string;
}

/**
 * Verifies Google ID tokens server-side (never trusts a client-asserted
 * email). Follows the same "absent keys => graceful no-op" pattern as the
 * FCM/VAPID push adapters: if `GOOGLE_CLIENT_ID` isn't configured, the
 * endpoint fails clearly (503) instead of the process crashing at boot.
 */
@Injectable()
export class GoogleAuthService {
  private readonly client: OAuth2Client | null;
  private readonly clientId: string;

  constructor(config: ConfigService) {
    const google = config.getOrThrow<{ clientId: string; enabled: boolean }>(
      'auth.google',
    );
    this.clientId = google.clientId;
    this.client = google.enabled ? new OAuth2Client(google.clientId) : null;
  }

  async verifyIdToken(idToken: string): Promise<GoogleProfile> {
    if (!this.client) {
      throw new ServiceUnavailableException({
        code: 'GOOGLE_SIGNIN_NOT_CONFIGURED',
        message: 'Google Sign-In is not configured on this server.',
      });
    }

    let ticket;
    try {
      ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.clientId,
      });
    } catch {
      throw new BadGatewayException({
        code: 'GOOGLE_TOKEN_INVALID',
        message: 'Google ID token could not be verified.',
      });
    }

    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email || !payload.email_verified) {
      throw new BadGatewayException({
        code: 'GOOGLE_TOKEN_INVALID',
        message: 'Google ID token did not contain a verified email.',
      });
    }

    return { googleId: payload.sub, email: payload.email };
  }
}
