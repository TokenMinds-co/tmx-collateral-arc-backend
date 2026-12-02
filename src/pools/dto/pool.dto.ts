import {
  IsIn,
  IsInt,
  IsUUID,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PoolAmountDto {
  @ApiProperty() @IsString() investorId: string;
  @ApiProperty() @Type(() => Number) @IsNumber() @IsPositive() amount: number;
  /**
   * Deposits only. 'wallet' pays USDC from the investor's connected wallet.
   * 'bank' takes USD from the linked bank account and converts it to USDC.
   */
  @ApiPropertyOptional({ enum: ['wallet', 'bank'] })
  @IsOptional()
  @IsIn(['wallet', 'bank'])
  fundingSource?: 'wallet' | 'bank';
  /**
   * Withdrawals only. 'wallet' sends USDC to the connected wallet. 'bank'
   * converts it to USD and pays the linked bank account.
   */
  @ApiPropertyOptional({ enum: ['wallet', 'bank'] })
  @IsOptional()
  @IsIn(['wallet', 'bank'])
  payoutTo?: 'wallet' | 'bank';
  /** Deposits from a bank: which of the investor's accounts. Default: their default account. */
  @ApiPropertyOptional() @IsOptional() @IsUUID() bankAccountId?: string;
}

export class CreatePoolDto {
  @ApiProperty() @IsString() managerId: string;
  @ApiProperty() @IsString() name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiProperty()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  targetApy: number;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(0) lockDays: number;
  @ApiProperty() @Type(() => Number) @IsNumber() @IsPositive() maxSize: number;
}
