import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Length,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LinkBankAccountDto {
  @ApiProperty() @IsString() @IsNotEmpty() bankName: string;
  @ApiProperty() @IsString() @IsNotEmpty() accountHolder: string;
  @ApiProperty() @IsString() @Length(4, 34) accountNumber: string;
  @ApiPropertyOptional() @IsOptional() @IsString() country?: string;
}

export class SetPayoutMethodDto {
  @ApiProperty({ enum: ['bank', 'wallet'] })
  @IsIn(['bank', 'wallet'])
  method: 'bank' | 'wallet';
}

export class BankAmountDto {
  @ApiProperty() @Type(() => Number) @IsNumber() @IsPositive() amount: number;
}
