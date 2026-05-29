import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Options,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PublicService } from './public.service';

class EscrowFundedDto {
  @ApiProperty() @IsString() escrow_number: string;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(0.01) amount: number;
  @ApiPropertyOptional() @IsOptional() @IsString() tx_hash?: string;
}

@ApiTags('Public')
@SkipThrottle()
@Controller('api/public')
export class PublicController {
  constructor(private readonly svc: PublicService) {}

  @Options('escrow-funded')
  preflight() {
    return null;
  }

  @Post('escrow-funded')
  @HttpCode(200)
  @ApiOperation({ summary: 'Webhook: buyer funded escrow' })
  async escrowFunded(
    @Body() dto: EscrowFundedDto,
    @Headers('x-webhook-secret') givenSecret?: string,
  ) {
    const secret = process.env.BUYER_FUNDING_SECRET;
    if (secret && givenSecret !== secret) {
      throw new UnauthorizedException('invalid signature');
    }
    return this.svc.escrowFunded(dto.escrow_number, dto.amount, dto.tx_hash);
  }
}
