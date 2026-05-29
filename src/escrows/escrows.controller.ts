import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { EscrowsService } from './escrows.service';
import { IsNumber, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

class ShareEscrowDto {
  @ApiProperty() @IsString() arId: string;
}

class SimulateBuyerFundingDto {
  @ApiProperty() @IsString() arId: string;
  @ApiProperty() @IsString() escrowWallet: string;
  @ApiProperty() @Type(() => Number) @IsNumber() amount: number;
}

@ApiTags('Escrows')
@Controller('api/v1/escrows')
export class EscrowsController {
  constructor(private readonly svc: EscrowsService) {}

  @Get()
  @ApiOperation({ summary: 'List all escrows with AR data' })
  list() {
    return this.svc.listAll();
  }

  @Get('by-merchant/:merchantId')
  @ApiOperation({ summary: 'List escrows scoped to a merchant' })
  listByMerchant(@Param('merchantId') merchantId: string) {
    return this.svc.listByMerchant(merchantId);
  }

  @Get(':escrowNumber')
  @ApiOperation({
    summary: 'Get escrow detail with AR, transactions, merchant',
  })
  detail(@Param('escrowNumber') escrowNumber: string) {
    return this.svc.getDetail(escrowNumber);
  }

  @Post(':escrowId/share')
  @ApiOperation({ summary: 'Share escrow with buyer (legacy)' })
  share(@Param('escrowId') escrowId: string, @Body() dto: ShareEscrowDto) {
    return this.svc.shareEscrow(escrowId, dto.arId);
  }

  @Post(':escrowId/simulate-buyer-funding')
  @ApiOperation({ summary: 'Simulate buyer funding (demo)' })
  simulateFunding(
    @Param('escrowId') escrowId: string,
    @Body() dto: SimulateBuyerFundingDto,
  ) {
    return this.svc.simulateBuyerFunding(
      escrowId,
      dto.arId,
      dto.escrowWallet,
      dto.amount,
    );
  }
}
