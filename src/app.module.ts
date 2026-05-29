import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma.module';
import { UsersModule } from './users/users.module';
import { HealthModule } from './health/health.module';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { HttpModule } from '@nestjs/axios';
import { ARModule } from './ar/ar.module';
import { TransactionsModule } from './transactions/transactions.module';
import { EscrowsModule } from './escrows/escrows.module';
import { WalletsModule } from './wallets/wallets.module';
import { PositionsModule } from './positions/positions.module';
import { AppUsersModule } from './app-users/app-users.module';
import { PublicModule } from './public/public.module';

@Module({
  imports: [
    ConfigModule.forRoot(),
    JwtModule.register({
      global: true,
      secret: process.env.FINGERPRINT!,
      signOptions: { expiresIn: '7d' },
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 20,
      },
    ]),
    HttpModule,
    PrismaModule,
    UsersModule,
    HealthModule,
    ARModule,
    TransactionsModule,
    EscrowsModule,
    WalletsModule,
    PositionsModule,
    AppUsersModule,
    PublicModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
