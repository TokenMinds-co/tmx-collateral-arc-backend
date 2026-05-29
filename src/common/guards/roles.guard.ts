import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { AuthenticatedRequest } from './jwt.guard';

export const Roles = (roles: Role[]) => SetMetadata('roles', roles);

@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger(RolesGuard.name);
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>('roles', [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!user) {
      this.logger.warn(
        'RolesGuard: No user found in request. Make sure JwtAuthGuard runs before RolesGuard.',
      );
      return false; // No user found, deny access
    }

    if (!user.roles) {
      this.logger.warn('RolesGuard: User found but no roles assigned:', user);
      return false; // No roles found, deny access
    }

    return requiredRoles.some((role) => user.roles.includes(role));
  }
}
