import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ARService } from './ar.service';
import {
  CreateARDto,
  RejectARDto,
  RequestDetailsDto,
  RunBuyerVerificationDto,
  RecordBuyerConfirmationDto,
  RecordAssignmentDto,
  ApproveARDto,
  ApproveAndCreateRouteDto,
  BuyerDisputeDto,
  SetupPaymentRoutingDto,
  SetupEscrowSettlementDto,
  SendFinancingDto,
  RecordRepaymentDto,
  ReleaseEscrowDto,
  DistributeSettlementDto,
} from './dto/ar.dto';

@ApiTags('AR')
@Controller('api/v1/ar')
export class ARController {
  constructor(private readonly arService: ARService) {}

  @Get()
  @ApiOperation({
    summary: 'List all ARs (optionally filtered by merchant_id)',
  })
  list(@Query('merchant_id') merchantId?: string) {
    return this.arService.listARs(merchantId);
  }

  @Get(':arNumber')
  @ApiOperation({ summary: 'Get full AR detail (aggregated)' })
  detail(@Param('arNumber') arNumber: string) {
    return this.arService.getARDetail(arNumber);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new AR' })
  create(@Body() dto: CreateARDto) {
    return this.arService.createAR(dto);
  }

  @Post(':arId/start-review')
  @ApiOperation({ summary: 'Submitted → Review Pending' })
  startReview(@Param('arId') arId: string) {
    return this.arService.startReview(arId);
  }

  @Post(':arId/run-buyer-verification')
  @ApiOperation({ summary: 'Run buyer verification (pass/fail)' })
  runBuyerVerification(
    @Param('arId') arId: string,
    @Body() dto: RunBuyerVerificationDto,
  ) {
    return this.arService.runBuyerVerification(
      arId,
      dto.currentStage,
      dto.passed,
    );
  }

  @Post(':arId/simulate-buyer-verified')
  @ApiOperation({ summary: 'Buyer Not Verified → Review Pending (simulation)' })
  simulateBuyerVerified(@Param('arId') arId: string) {
    return this.arService.simulateBuyerVerified(arId);
  }

  @Post(':arId/send-buyer-confirmation')
  @ApiOperation({
    summary: 'Send confirmation email to buyer with a one-time link',
  })
  sendBuyerConfirmation(@Param('arId') arId: string) {
    return this.arService.sendBuyerConfirmation(arId);
  }

  @Post(':arId/run-verification')
  @ApiOperation({ summary: 'Under Review → Verified' })
  runVerification(@Param('arId') arId: string) {
    return this.arService.runVerification(arId);
  }

  @Post(':arId/record-buyer-confirmation')
  @ApiOperation({ summary: 'Record buyer confirmation or dispute' })
  recordBuyerConfirmation(
    @Param('arId') arId: string,
    @Body() dto: RecordBuyerConfirmationDto,
  ) {
    return this.arService.recordBuyerConfirmation(arId, dto);
  }

  @Post(':arId/record-assignment')
  @ApiOperation({ summary: 'Record receivable assignment' })
  recordAssignment(
    @Param('arId') arId: string,
    @Body() dto: RecordAssignmentDto,
  ) {
    return this.arService.recordAssignment(arId, dto);
  }

  @Post(':arId/approve')
  @ApiOperation({ summary: 'Approve AR' })
  approve(@Param('arId') arId: string, @Body() dto: ApproveARDto) {
    return this.arService.approveAR(arId, dto.fromStage);
  }

  @Post(':arId/reject')
  @ApiOperation({ summary: 'Reject AR' })
  reject(@Param('arId') arId: string, @Body() dto: RejectARDto) {
    return this.arService.rejectAR(arId, dto.currentStage, dto.reason);
  }

  @Post(':arId/request-details')
  @ApiOperation({ summary: 'Request additional details from merchant' })
  requestDetails(@Param('arId') arId: string, @Body() dto: RequestDetailsDto) {
    return this.arService.requestDetails(arId, dto.currentStage, dto.note);
  }

  @Post(':arId/approve-and-create-route')
  @ApiOperation({ summary: 'Approve + create payment route in one step' })
  approveAndCreateRoute(
    @Param('arId') arId: string,
    @Body() dto: ApproveAndCreateRouteDto,
  ) {
    return this.arService.approveAndCreateRoute(arId, dto);
  }

  @Post(':arId/send-buyer-notice')
  @ApiOperation({ summary: 'Send buyer notice of assignment' })
  sendBuyerNotice(@Param('arId') arId: string) {
    return this.arService.sendBuyerNotice(arId);
  }

  @Post(':arId/resend-buyer-instructions')
  @ApiOperation({ summary: 'Resend buyer payment instructions email' })
  resendBuyerInstructions(@Param('arId') arId: string) {
    return this.arService.resendBuyerInstructions(arId);
  }

  @Post(':arId/buyer-acknowledge')
  @ApiOperation({ summary: 'Buyer acknowledges the receivable assignment' })
  buyerAcknowledge(@Param('arId') arId: string) {
    return this.arService.buyerAcknowledge(arId);
  }

  @Post(':arId/buyer-dispute')
  @ApiOperation({ summary: 'Buyer raises a dispute' })
  buyerDispute(@Param('arId') arId: string, @Body() dto: BuyerDisputeDto) {
    return this.arService.buyerDispute(arId, dto.reason, dto.fromStage);
  }

  @Post(':arId/setup-payment-routing')
  @ApiOperation({ summary: 'Setup direct payment routing (legacy)' })
  setupPaymentRouting(
    @Param('arId') arId: string,
    @Body() dto: SetupPaymentRoutingDto,
  ) {
    return this.arService.setupPaymentRouting(arId, dto);
  }

  @Post(':arId/setup-escrow-settlement')
  @ApiOperation({ summary: 'Setup escrow-based settlement (legacy)' })
  setupEscrowSettlement(
    @Param('arId') arId: string,
    @Body() dto: SetupEscrowSettlementDto,
  ) {
    return this.arService.setupEscrowSettlement(arId, dto);
  }

  @Post(':arId/send-financing')
  @ApiOperation({ summary: 'Disburse financing to merchant' })
  sendFinancing(@Param('arId') arId: string, @Body() dto: SendFinancingDto) {
    return this.arService.sendFinancing(arId, dto);
  }

  @Post(':arId/record-repayment')
  @ApiOperation({ summary: 'Record buyer repayment' })
  recordRepayment(
    @Param('arId') arId: string,
    @Body() dto: RecordRepaymentDto,
  ) {
    return this.arService.recordRepayment(arId, dto);
  }

  @Post(':arId/release-escrow')
  @ApiOperation({ summary: 'Release escrow on-chain' })
  releaseEscrow(@Param('arId') arId: string, @Body() dto: ReleaseEscrowDto) {
    return this.arService.releaseEscrow(arId, dto);
  }

  @Post(':arId/distribute-settlement')
  @ApiOperation({ summary: 'Final settlement distribution' })
  distributeSettlement(
    @Param('arId') arId: string,
    @Body() dto: DistributeSettlementDto,
  ) {
    return this.arService.distributeSettlement(arId, dto);
  }

  @Post(':arId/close-position')
  @ApiOperation({ summary: 'Close financing position' })
  closePosition(@Param('arId') arId: string) {
    return this.arService.closePosition(arId);
  }
}
