import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { TransactionsService } from './transactions.service';

@ApiTags('Transactions')
@Controller('api/v1/transactions')
export class TransactionsController {
  constructor(private readonly svc: TransactionsService) {}

  @Get()
  @ApiOperation({
    summary: 'List all transactions (optionally filtered by merchant_id)',
  })
  list(@Query('merchant_id') merchantId?: string) {
    return this.svc.listAll(merchantId);
  }

  @Get(':txNumber')
  @ApiOperation({ summary: 'Get transaction detail (aggregated)' })
  detail(@Param('txNumber') txNumber: string) {
    return this.svc.getDetail(txNumber);
  }
}
