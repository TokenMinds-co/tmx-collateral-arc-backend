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
  @ApiOperation({ summary: 'Linked bank account for a user (or null)' })
  getAccount(@Param('userId') userId: string) {
    return this.svc.getAccount(userId);
  }

  @Get('user/:userId/payout')
  @ApiOperation({
    summary: 'Seller payout setup: method in use, bank and wallet',
  })
  payoutSetup(@Param('userId') userId: string) {
    return this.svc.getPayoutSetup(userId);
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
  @ApiOperation({ summary: 'Link a bank account (simulated verification)' })
  link(@Param('userId') userId: string, @Body() dto: LinkBankAccountDto) {
    return this.svc.link(userId, dto);
  }

  @Delete('user/:userId')
  @ApiOperation({ summary: 'Disconnect the linked bank account' })
  unlink(@Param('userId') userId: string) {
    return this.svc.unlink(userId);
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
