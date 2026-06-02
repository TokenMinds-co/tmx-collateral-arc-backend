import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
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
import { ConfirmWithKycDto } from '../ar/dto/ar.dto';

class EscrowFundedDto {
  @ApiProperty() @IsString() escrow_number: string;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(0.01) amount: number;
  @ApiPropertyOptional() @IsOptional() @IsString() tx_hash?: string;
}

class SubmitPaymentDto {
  @ApiProperty() @IsString() tx_hash: string;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(0.01) amount: number;
  @ApiProperty() @IsString() from_address: string;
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

  @Get('buyer-confirm/:token/details')
  @ApiOperation({
    summary: 'Get buyer confirmation details as JSON (for frontend flow)',
  })
  async getBuyerConfirmDetails(@Param('token') token: string) {
    return this.svc.getBuyerConfirmDetails(token);
  }

  @Post('buyer-confirm/:token/confirm-with-kyc')
  @HttpCode(200)
  @ApiOperation({ summary: 'Submit buyer confirmation with KYC data' })
  async confirmWithKyc(
    @Param('token') token: string,
    @Body() dto: ConfirmWithKycDto,
  ) {
    return this.svc.confirmWithKyc(token, dto, this.arService);
  }

  // ─── Buyer payment page ───────────────────────────────────────────────────

  @Get('pay/:token')
  @ApiOperation({ summary: 'Get payment details for a buyer payment link' })
  async getPaymentDetails(@Param('token') token: string) {
    const data = await this.svc.getPaymentDetails(token);
    if (!data) throw new NotFoundException('Payment link not found or expired');
    return data;
  }

  @Post('pay/:token/submit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Record a USDC repayment from buyer' })
  async submitPayment(
    @Param('token') token: string,
    @Body() dto: SubmitPaymentDto,
  ) {
    return this.svc.submitPayment(
      token,
      dto.tx_hash,
      dto.amount,
      dto.from_address,
    );
  }
}
