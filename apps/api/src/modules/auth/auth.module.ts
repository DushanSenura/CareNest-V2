import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { ContextService } from './context.service.js';
import { MfaService } from './mfa.service.js';

@Module({
  controllers: [AuthController],
  providers: [AuthService, ContextService, MfaService],
  exports: [AuthService],
})
export class AuthModule {}
