/**
 * Mailer abstraction so the transport (console/dev now, SMTP later) can be
 * swapped without touching AuthService. Only the operations Auth actually
 * needs are exposed — this is not a generic email-sending facade.
 */
export interface Mailer {
  sendPasswordResetEmail(params: {
    to: string;
    resetUrl: string;
    ttlMinutes: number;
  }): Promise<void>;
}
