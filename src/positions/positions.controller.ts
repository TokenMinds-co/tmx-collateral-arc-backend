import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { PositionsService } from './positions.service';

@ApiTags('Positions')
@Controller('api/v1/positions')
export class PositionsController {
  constructor(private readonly svc: PositionsService) {}

  @Get()
  @ApiOperation({ summary: 'List all financing positions with AR data' })
  list() {
    return this.svc.listAll();
  }

  @Get(':positionNumber')
  @ApiOperation({ summary: 'Get position detail' })
  detail(@Param('positionNumber') positionNumber: string) {
    return this.svc.getDetail(positionNumber);
  }
}
