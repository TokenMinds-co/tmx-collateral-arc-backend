import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DemoService } from './demo.service';

@ApiTags('Demo')
@Controller('api/v1/demo')
export class DemoController {
  constructor(private readonly svc: DemoService) {}

  @Get('status')
  @ApiOperation({ summary: 'Whether the demo reset is turned on' })
  status() {
    return this.svc.status();
  }

  @Post('reset')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Delete all demo activity and restore the starting data (needs DEMO_RESET_ENABLED=true)',
  })
  reset() {
    return this.svc.reset();
  }
}
