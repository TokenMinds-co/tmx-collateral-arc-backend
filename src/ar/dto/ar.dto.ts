import {
  IsEnum,
  IsOptional,
  IsString,
  IsNumber,
  IsDateString,
  IsIn,
  IsUUID,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateARDto {
  @ApiProperty() @IsString() merchantId: string;
  @ApiProperty() @IsString() buyerName: string;
  @ApiPropertyOptional() @IsOptional() @IsString() buyerWallet?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() buyerContact?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() buyerJurisdiction?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() buyerRegNo?: string;
  @ApiProperty() @Type(() => Number) @IsNumber() invoiceAmount: number;
  @ApiProperty() @Type(() => Number) @IsNumber() financingAmount: number;
  @ApiPropertyOptional()
  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  apr?: number;
  /**
   * The pool the seller wants to be financed from. When set, the fee is
   * priced from that pool's yearly rate and term, and `apr` is ignored.
   */
  @ApiPropertyOptional() @IsOptional() @IsUUID() poolId?: string;
  /**
   * Where the seller wants to be paid for this invoice: one of their bank
   * accounts, or their wallet. Defaults to their default payout method. It is
   * stored on the invoice and used for both payments.
   */
  @ApiPropertyOptional({ enum: ['bank', 'wallet'] })
  @IsOptional()
  @IsIn(['bank', 'wallet'])
  payoutMethod?: 'bank' | 'wallet';
  @ApiPropertyOptional() @IsOptional() @IsUUID() payoutBankAccountId?: string;
  @ApiProperty() @IsDateString() dueDate: string;
  @ApiPropertyOptional()
  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  riskScore?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() cargoTradeRef?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cargoBlNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cargoShipmentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cargoCommodity?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cargoCarrier?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cargoOrigin?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cargoDestination?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  cargoDeliveryDate?: string;
}

export class AdvanceStageDto {
  @ApiPropertyOptional() @IsOptional() @IsString() note?: string;
}

export class RejectARDto {
  @ApiPropertyOptional() @IsOptional() @IsString() reason?: string;
  @ApiProperty() @IsString() currentStage: string;
}

export class RequestDetailsDto {
  @ApiProperty() @IsString() currentStage: string;
  @ApiPropertyOptional() @IsOptional() @IsString() note?: string;
}

export class RunBuyerVerificationDto {
  @ApiProperty() @IsString() currentStage: string;
  @ApiProperty() passed: boolean;
}

export class RecordBuyerConfirmationDto {
  @ApiProperty() @IsString() buyerName: string;
  @ApiProperty() @Type(() => Number) @IsNumber() confirmedAmount: number;
  @ApiProperty() @IsDateString() confirmedDueDate: string;
  @ApiProperty() dispute: boolean;
  @ApiProperty() acknowledged: boolean;
}

export class RecordAssignmentDto {
  @ApiProperty() @IsString() assignmentType: string;
  @ApiProperty() noticeSent: boolean;
  @ApiProperty() buyerAcknowledged: boolean;
}

export class ApproveARDto {
  @ApiPropertyOptional() @IsOptional() @IsString() fromStage?: string;
}

export class ApproveAndCreateRouteDto {
  @ApiProperty() @IsString() fromStage: string;
  @ApiProperty() @Type(() => Number) @IsNumber() financingAmount: number;
  @ApiProperty() @Type(() => Number) @IsNumber() apr: number;
  @ApiProperty() @IsDateString() dueDate: string;
  @ApiProperty() @IsString() merchantPayoutAccount: string;
  @ApiProperty() @IsString() buyerEmail: string;
  @ApiProperty() @IsEnum(['payment_routing', 'escrow']) settlementMethod:
    | 'payment_routing'
    | 'escrow';
  @ApiProperty() @IsString() arNumber: string;
}

export class BuyerDisputeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() reason?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() fromStage?: string;
}

export class SetupPaymentRoutingDto {
  @ApiProperty() @IsString() settlementWallet: string;
  @ApiProperty() @IsString() repaymentAccount: string;
  @ApiProperty() @IsString() buyerPaymentInstruction: string;
  @ApiProperty() @IsDateString() dueDate: string;
  @ApiProperty() @IsString() routingRules: string;
}

export class SetupEscrowSettlementDto {
  @ApiProperty() @IsString() stablecoin: string;
  @ApiProperty() @IsString() network: string;
  @ApiProperty() @Type(() => Number) @IsNumber() apr: number;
  @ApiProperty() @IsDateString() maturityDate: string;
  @ApiProperty() @Type(() => Number) @IsNumber() amount: number;
}

export class SendFinancingDto {
  @ApiProperty() @IsString() merchantId: string;
  @ApiProperty() @Type(() => Number) @IsNumber() amount: number;
  @ApiProperty() @Type(() => Number) @IsNumber() apr: number;
  @ApiPropertyOptional() @IsOptional() @IsString() escrowId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() fromStage?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() txHash?: string;
  /** When set, the invoice is funded from this investor pool. */
  @ApiPropertyOptional() @IsOptional() @IsString() poolId?: string;
}

export class RecordRepaymentDto {
  @ApiProperty() @Type(() => Number) @IsNumber() amount: number;
  @ApiProperty() @IsString() settlementWallet: string;
}

export class ReleaseEscrowDto {
  @ApiProperty() @IsString() escrowId: string;
  @ApiProperty() @IsString() escrowWallet: string;
  @ApiProperty() @Type(() => Number) @IsNumber() amount: number;
}

export class DistributeSettlementDto {
  @ApiProperty() @Type(() => Number) @IsNumber() totalAmount: number;
  @ApiProperty() @Type(() => Number) @IsNumber() financierPrincipal: number;
  @ApiProperty() @Type(() => Number) @IsNumber() financierInterest: number;
  @ApiProperty() @Type(() => Number) @IsNumber() merchantResidual: number;
  @ApiProperty() @Type(() => Number) @IsNumber() fee: number;
  @ApiProperty() @IsString() merchantId: string;
  @ApiProperty() @IsString() settlementWallet: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  merchantPayoutAddress?: string;
}

export class ConfirmWithKycDto {
  @ApiProperty({ enum: ['confirm', 'dispute'] }) @IsString() action:
    | 'confirm'
    | 'dispute';
  @ApiPropertyOptional() @IsOptional() @IsString() disputeReason?: string;
  @ApiProperty() @IsString() fullName: string;
  @ApiProperty() @IsString() dateOfBirth: string;
  @ApiProperty() @IsString() documentType: string;
  @ApiProperty() @IsString() documentNumber: string;
  @ApiProperty() @IsString() nationality: string;
}
