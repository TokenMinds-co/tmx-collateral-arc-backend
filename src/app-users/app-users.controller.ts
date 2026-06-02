import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { AppUsersService } from './app-users.service';

@ApiTags('AppUsers')
@Controller('api/v1/app-users')
export class AppUsersController {
  constructor(private readonly svc: AppUsersService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get app user by ID' })
  getById(@Param('id') id: string) {
    return this.svc.getById(id);
  }
}
