import { Module } from '@nestjs/common';
import { PoolsController } from './pools.controller';
import { PoolsService } from './pools.service';
import { PrismaModule } from '../prisma.module';
import { BankingModule } from '../banking/banking.module';

@Module({
  imports: [PrismaModule, BankingModule],
  controllers: [PoolsController],
  providers: [PoolsService],
})
export class PoolsModule {}
