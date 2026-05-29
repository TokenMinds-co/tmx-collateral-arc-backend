import { Module } from '@nestjs/common';
import { ARController } from './ar.controller';
import { ARService } from './ar.service';
import { PrismaModule } from '../prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ARController],
  providers: [ARService],
  exports: [ARService],
})
export class ARModule {}
