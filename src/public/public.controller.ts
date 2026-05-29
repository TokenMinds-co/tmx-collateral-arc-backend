import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Options,
  Param,
  Post,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Response } from 'express';
import { PublicService } from './public.service';
import { ARService } from '../ar/ar.service';

class EscrowFundedDto {
  @ApiProperty() @IsString() escrow_number: string;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(0.01) amount: number;
  @ApiPropertyOptional() @IsOptional() @IsString() tx_hash?: string;
}

@ApiTags('Public')
@SkipThrottle()
@Controller('api/public')
export class PublicController {
  constructor(
    private readonly svc: PublicService,
    private readonly arService: ARService,
  ) {}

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

  @Get('buyer-confirm/:token')
  @ApiOperation({
    summary: 'Buyer confirmation page (shows confirm/dispute UI)',
  })
  async buyerConfirmPage(@Param('token') token: string, @Res() res: Response) {
    const html = await this.svc.getBuyerConfirmPage(token);
    res.type('html').send(html);
  }

  @Get('buyer-confirm/:token/confirm')
  @ApiOperation({ summary: 'Buyer confirms invoice' })
  async buyerConfirm(@Param('token') token: string, @Res() res: Response) {
    const html = await this.svc.processBuyerAction(
      token,
      'confirm',
      this.arService,
    );
    res.type('html').send(html);
  }

  @Get('buyer-confirm/:token/dispute')
  @ApiOperation({ summary: 'Buyer disputes invoice' })
  async buyerDispute(@Param('token') token: string, @Res() res: Response) {
    const html = await this.svc.processBuyerAction(
      token,
      'dispute',
      this.arService,
    );
    res.type('html').send(html);
  }
}
