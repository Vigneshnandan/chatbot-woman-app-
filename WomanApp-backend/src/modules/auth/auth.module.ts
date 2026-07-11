import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MAILER } from './auth.constants';
import { GoogleAuthService } from './google-auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { LoginThrottleService } from './login-throttle.service';
import { ConsoleMailerService } from './mailer/console-mailer.service';
import { TokenService } from './token.service';

/**
 * Auth module — email/password + Google sign-in, JWT access/refresh with
 * rotation & reuse detection, password reset, RBAC guards, account lifecycle.
 *
 * `JwtAuthGuard` and `RolesGuard` are registered here as `APP_GUARD`
 * providers (not in AppModule) so "authenticated by default" is enforced
 * application-wide purely by importing this module — Nest treats `APP_GUARD`
 * as a global multi-provider token regardless of which module declares it.
 */
@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    GoogleAuthService,
    LoginThrottleService,
    { provide: MAILER, useClass: ConsoleMailerService },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [TokenService],
})
export class AuthModule {}
