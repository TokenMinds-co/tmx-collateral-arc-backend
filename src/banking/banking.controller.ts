import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { BankingService } from './banking.service';
import {
  BankAmountDto,
  LinkBankAccountDto,
  SetPayoutMethodDto,
} from './dto/banking.dto';

@ApiTags('Banking')
@Controller('api/v1/banking')
export class BankingController {
  constructor(private readonly svc: BankingService) {}

  @Get('user/:userId')
  @ApiOperation({ summary: 'Bank accounts of a user, default first' })
  getAccount(@Param('userId') userId: string) {
    return this.svc.getAccount(userId);
  }

  @Get('user/:userId/setup')
  @ApiOperation({
    summary:
      'Bank accounts and wallet of a user, what still uses each, and the default payout method',
  })
  setup(@Param('userId') userId: string) {
    return this.svc.getSetup(userId);
  }

  @Post('user/:userId/payout-method')
  @HttpCode(200)
  @ApiOperation({ summary: 'Choose how a seller is paid: bank or wallet' })
  setPayoutMethod(
    @Param('userId') userId: string,
    @Body() dto: SetPayoutMethodDto,
  ) {
    return this.svc.setPayoutMethod(userId, dto.method);
  }

  @Post('user/:userId/link')
  @ApiOperation({ summary: 'Add a bank account (simulated verification)' })
  link(@Param('userId') userId: string, @Body() dto: LinkBankAccountDto) {
    return this.svc.link(userId, dto);
  }

  @Post('user/:userId/accounts/:accountId/default')
  @HttpCode(200)
  @ApiOperation({ summary: 'Make this bank account the default' })
  setDefault(
    @Param('userId') userId: string,
    @Param('accountId') accountId: string,
  ) {
    return this.svc.setDefault(userId, accountId);
  }

  @Delete('user/:userId/accounts/:accountId')
  @ApiOperation({
    summary: 'Remove a bank account (refused while an invoice or pool uses it)',
  })
  unlink(
    @Param('userId') userId: string,
    @Param('accountId') accountId: string,
  ) {
    return this.svc.unlink(userId, accountId);
  }

  @Post('user/:userId/onramp')
  @ApiOperation({ summary: 'Simulated USD bank transfer converted to USDC' })
  onramp(@Param('userId') userId: string, @Body() dto: BankAmountDto) {
    return this.svc.onramp(userId, dto.amount);
  }

  @Post('user/:userId/offramp')
  @ApiOperation({ summary: 'Simulated USDC conversion and USD bank payout' })
  offramp(@Param('userId') userId: string, @Body() dto: BankAmountDto) {
    return this.svc.offramp(userId, dto.amount);
  }
}
