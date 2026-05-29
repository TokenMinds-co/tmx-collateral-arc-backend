import { Module } from '@nestjs/common';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';
import { PrismaModule } from '../prisma.module';
import { ARModule } from '../ar/ar.module';

@Module({
  imports: [PrismaModule, ARModule],
  controllers: [PublicController],
  providers: [PublicService],
})
export class PublicModule {}
