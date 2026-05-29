/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/unbound-method */
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { JwtAuthGuard, JwtPayload } from './jwt.guard';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let jwtService: JwtService;

  const mockJwtPayload: JwtPayload = {
    id: '123',
    address: '0x1234567890123456789012345678901234567890',
    roles: [Role.USER],
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    iss: 'test-issuer',
  };

  const mockRequest = (authHeader?: string) => ({
    headers: {
      authorization: authHeader,
    },
  });

  const mockExecutionContext = (authHeader?: string): ExecutionContext => {
    const request = mockRequest(authHeader);
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as ExecutionContext;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtAuthGuard,
        {
          provide: JwtService,
          useValue: {
            verifyAsync: jest.fn(),
          },
        },
      ],
    }).compile();

    guard = module.get<JwtAuthGuard>(JwtAuthGuard);
    jwtService = module.get<JwtService>(JwtService);
  });

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  describe('canActivate', () => {
    it('should return true for valid token', async () => {
      const context = mockExecutionContext('Bearer valid-token');
      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue(mockJwtPayload);

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(jwtService.verifyAsync).toHaveBeenCalledWith('valid-token', {
        secret: process.env.FINGERPRINT,
      });
    });

    it('should attach user payload to request object', async () => {
      const request = mockRequest('Bearer valid-token');
      const context = {
        switchToHttp: () => ({
          getRequest: () => request,
        }),
      } as ExecutionContext;

      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue(mockJwtPayload);

      await guard.canActivate(context);

      expect((request as any).user).toEqual(mockJwtPayload);
    });

    it('should throw UnauthorizedException when no authorization header is provided', async () => {
      const context = mockExecutionContext();

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(guard.canActivate(context)).rejects.toThrow(
        'Missing authorization token',
      );
    });

    it('should throw UnauthorizedException when authorization header is empty', async () => {
      const context = mockExecutionContext('');

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(guard.canActivate(context)).rejects.toThrow(
        'Missing authorization token',
      );
    });

    it('should throw UnauthorizedException when token type is not Bearer', async () => {
      const context = mockExecutionContext('Basic invalid-token');

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(guard.canActivate(context)).rejects.toThrow(
        'Missing authorization token',
      );
    });

    it('should throw UnauthorizedException when token verification fails', async () => {
      const context = mockExecutionContext('Bearer invalid-token');
      jest
        .spyOn(jwtService, 'verifyAsync')
        .mockRejectedValue(new Error('Invalid token'));

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(guard.canActivate(context)).rejects.toThrow(
        'Invalid or expired token',
      );
    });

    it('should throw UnauthorizedException when token is expired', async () => {
      const context = mockExecutionContext('Bearer expired-token');
      jest
        .spyOn(jwtService, 'verifyAsync')
        .mockRejectedValue(new Error('Token expired'));

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(guard.canActivate(context)).rejects.toThrow(
        'Invalid or expired token',
      );
    });

    it('should handle token with multiple roles', async () => {
      const multiRolePayload: JwtPayload = {
        ...mockJwtPayload,
        roles: [Role.USER, Role.ADMIN],
      };
      const context = mockExecutionContext('Bearer valid-token');
      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue(multiRolePayload);

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      const request = context.switchToHttp().getRequest();
      expect(request.user.roles).toEqual([Role.USER, Role.ADMIN]);
    });

    it('should throw UnauthorizedException when authorization header has only Bearer', async () => {
      const context = mockExecutionContext('Bearer');

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(guard.canActivate(context)).rejects.toThrow(
        'Missing authorization token',
      );
    });

    it('should throw UnauthorizedException for authorization header with extra whitespace', async () => {
      const context = mockExecutionContext('Bearer  valid-token');

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(guard.canActivate(context)).rejects.toThrow(
        'Missing authorization token',
      );
    });
  });
});
