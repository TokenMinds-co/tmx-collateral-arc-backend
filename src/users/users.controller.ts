import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { BaseQueryDTO, SuccessResponseDTO } from 'src/utils/dto';
import { CreateUserDTO, UpdateUserDTO } from './dto/user.dto';

@ApiTags('users')
@Controller('api/v1/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Query users',
    description: 'Query users based on provided criteria',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Users retrieved successfully',
    schema: {
      example: {
        success: true,
        message: 'Users retrieved successfully',
        metadata: {
          limit: 10,
          page: 1,
          count: 3,
        },
        data: {
          users: [
            {
              id: 'usr-eqvzyy1hoiyp9updsh0ahkvrx',
              name: 'mopong',
              email: 'mopong@example.com',
              createdAt: '2025-09-05T07:24:08.262Z',
              updatedAt: '2025-09-05T07:24:08.262Z',
              deletedAt: null,
            },
            {
              id: 'usr-lwohpuq2por3op6lp8wl0796k',
              name: 'moren',
              email: 'moren@example.com',
              createdAt: '2025-09-05T07:24:11.501Z',
              updatedAt: '2025-09-05T07:24:11.501Z',
              deletedAt: null,
            },
            {
              id: 'usr-tbrftf1u8uppzdymtjjuo9ryd',
              name: 'modeng',
              email: 'modeng@example.com',
              createdAt: '2025-09-05T07:24:00.535Z',
              updatedAt: '2025-09-05T07:24:00.535Z',
              deletedAt: null,
            },
          ],
        },
        statusCode: 200,
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Bad request',
    schema: {
      example: {
        message: [
          'limit must be one of the following values: 10, 20, 50, 100',
          'limit must be a number conforming to the specified constraints',
          'limit should not be empty',
        ],
        error: 'Bad Request',
        statusCode: 400,
      },
    },
  })
  async query(@Query() query: BaseQueryDTO): Promise<SuccessResponseDTO> {
    const { count, users } = await this.usersService.query(query);

    return {
      success: true,
      message: 'Users retrieved successfully',
      metadata: {
        limit: query.limit,
        page: query.page,
        count,
      },
      data: { users },
      statusCode: HttpStatus.OK,
    };
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get user by ID',
    description: "Retrieve a user's details by their unique ID",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User retrieved successfully',
    schema: {
      example: {
        success: true,
        message: 'User retrieved successfully',
        data: {
          id: 'usr-uiqvu9s9hdnatsbm7plesx4l5',
          name: 'aksdksad',
          email: 'aksdksad@example.com',
          createdAt: '2025-09-05T07:23:40.690Z',
          updatedAt: '2025-09-05T07:23:40.690Z',
          deletedAt: null,
        },
        statusCode: 200,
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'User not found',
    schema: {
      example: {
        message: 'User not found',
        error: 'Not Found',
        statusCode: 404,
      },
    },
  })
  async get(@Param('id') id: string): Promise<SuccessResponseDTO> {
    const user = await this.usersService.get({ id });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return {
      success: true,
      message: 'User retrieved successfully',
      data: user,
      statusCode: HttpStatus.OK,
    };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new user',
    description: 'Create a new user with the provided details',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'User created successfully',
    schema: {
      example: {
        success: true,
        message: 'User created successfully',
        data: {
          id: 'usr-q3sqcp34dzi3uwg4n24g40ogm',
          name: 'moren',
          email: 'moren@example.com',
          createdAt: '2025-09-05T07:26:12.827Z',
          updatedAt: '2025-09-05T07:26:12.827Z',
          deletedAt: null,
        },
        statusCode: 201,
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Bad request',
    schema: {
      example: {
        message: [
          'name should not be empty',
          'name must be a string',
          'email must be an email',
        ],
        error: 'Bad Request',
        statusCode: 400,
      },
    },
  })
  async createUser(
    @Body() createUserDto: CreateUserDTO,
  ): Promise<SuccessResponseDTO> {
    const newUser = await this.usersService.create(createUserDto);

    return {
      success: true,
      message: 'User created successfully',
      data: newUser,
      statusCode: HttpStatus.CREATED,
    };
  }

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update user',
    description: 'Update an existing user with the provided details',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User updated successfully',
    schema: {
      example: {
        success: true,
        message: 'User updated successfully',
        data: {
          id: 'usr-zuepapehgjipi0d6lnzx2p1nu',
          name: 'tonoooo',
          email: 'tonoooo@example.com',
          createdAt: '2025-09-05T07:26:46.772Z',
          updatedAt: '2025-09-05T07:26:52.818Z',
          deletedAt: null,
        },
        statusCode: 200,
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'User not found',
    schema: {
      example: {
        message: 'User not found',
        error: 'Not Found',
        statusCode: 404,
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Bad request',
    schema: {
      example: {
        message: ['name should not be empty', 'name must be a string'],
        error: 'Bad Request',
        statusCode: 400,
      },
    },
  })
  async updateUser(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDTO,
  ): Promise<SuccessResponseDTO> {
    const user = await this.usersService.get({ id });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const updatedUser = await this.usersService.update(id, updateUserDto);

    return {
      success: true,
      message: 'User updated successfully',
      data: updatedUser,
      statusCode: HttpStatus.OK,
    };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete user (soft delete)',
    description: 'Soft delete a user by setting deletedAt timestamp',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User deleted successfully',
    schema: {
      example: {
        success: true,
        message: 'User deleted successfully',
        data: {
          id: 'usr-zuepapehgjipi0d6lnzx2p1nu',
          name: 'tonoooo',
          email: 'tonoooo@example.com',
          createdAt: '2025-09-05T07:26:46.772Z',
          updatedAt: '2025-09-05T07:27:24.744Z',
          deletedAt: '2025-09-05T07:27:24.743Z',
        },
        statusCode: 200,
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'User not found',
    schema: {
      example: {
        message: 'User not found',
        error: 'Not Found',
        statusCode: 404,
      },
    },
  })
  async deleteUser(@Param('id') id: string): Promise<SuccessResponseDTO> {
    const user = await this.usersService.get({ id });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const deletedUser = await this.usersService.delete(id);

    return {
      success: true,
      message: 'User deleted successfully',
      data: deletedUser,
      statusCode: HttpStatus.OK,
    };
  }
}
