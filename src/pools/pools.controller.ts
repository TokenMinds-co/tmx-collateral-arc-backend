import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PoolsService } from './pools.service';
import { CreatePoolDto, PoolAmountDto } from './dto/pool.dto';

// Convention (same as the AR controller): GET detail takes the readable number
// (POOL-6001); POST actions take the database id.
@ApiTags('Pools')
@Controller('api/v1/pools')
export class PoolsController {
  constructor(private readonly svc: PoolsService) {}

  @Get()
  @ApiOperation({ summary: 'List all investor pools with computed NAV' })
  list() {
    return this.svc.list();
  }

  @Post()
  @ApiOperation({ summary: 'Create a pool (pool manager)' })
  create(@Body() dto: CreatePoolDto) {
    return this.svc.create(dto);
  }

  @Get('investor/:investorId')
  @ApiOperation({ summary: 'Investor portfolio across all pools' })
  portfolio(@Param('investorId') investorId: string) {
    return this.svc.investorPortfolio(investorId);
  }

  @Get(':poolNumber')
  @ApiOperation({
    summary: 'Pool detail: investors, funded invoices, activity',
  })
  detail(@Param('poolNumber') poolNumber: string) {
    return this.svc.detail(poolNumber);
  }

  @Post(':poolId/deposit')
  @ApiOperation({ summary: 'Investor deposits USDC into a pool' })
  deposit(@Param('poolId') poolId: string, @Body() dto: PoolAmountDto) {
    return this.svc.deposit(poolId, dto);
  }

  @Post(':poolId/withdraw')
  @ApiOperation({ summary: 'Investor withdraws USDC from a pool' })
  withdraw(@Param('poolId') poolId: string, @Body() dto: PoolAmountDto) {
    return this.svc.withdraw(poolId, dto);
  }
}
