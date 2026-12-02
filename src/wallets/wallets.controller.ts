import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import { WalletsService, WalletActionType } from './wallets.service';
import { IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';

class WalletActionDto {
  @ApiProperty({
    enum: [
      'Wallet Withdrawal',
      'Token Swap',
      'Wallet Transfer',
      'Yield Deposit',
    ],
  })
  @IsEnum([
    'Wallet Withdrawal',
    'Token Swap',
    'Wallet Transfer',
    'Yield Deposit',
  ])
  action: WalletActionType;

  @ApiProperty() @Type(() => Number) @IsNumber() amount: number;
  @ApiPropertyOptional() @IsOptional() @IsString() toAddress?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() network?: string;
}

@ApiTags('Wallets')
@Controller('api/v1/wallets')
export class WalletsController {
  constructor(private readonly svc: WalletsService) {}

  @Get('user/:userId')
  @ApiOperation({ summary: 'Get wallet by user ID' })
  getByUser(@Param('userId') userId: string) {
    return this.svc.getByUser(userId);
  }

  @Post('user/:userId/connect')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Investor or seller: connect their own wallet (simulated in the demo)',
  })
  connect(@Param('userId') userId: string) {
    return this.svc.connectOwnWallet(userId);
  }

  @Post('user/:userId/disconnect')
  @HttpCode(200)
  @ApiOperation({ summary: 'Investor or seller: disconnect their wallet' })
  disconnect(@Param('userId') userId: string) {
    return this.svc.disconnectOwnWallet(userId);
  }

  @Post('user/:userId/action')
  @ApiOperation({
    summary: 'Perform a wallet action (withdraw/swap/transfer/yield)',
  })
  action(@Param('userId') userId: string, @Body() dto: WalletActionDto) {
    return this.svc.walletAction(
      userId,
      dto.action,
      dto.amount,
      dto.toAddress,
      dto.network,
    );
  }
}
