import { Injectable, Logger } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { generateCustomId } from 'src/utils/lib';
import { QueryUserDTO, QueryUserResultDTO } from './dto/user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prismaService: PrismaService) {}
  private readonly logger = new Logger(UsersService.name);

  async query(payload: QueryUserDTO): Promise<QueryUserResultDTO> {
    try {
      const { limit, page, q } = payload;
      const whereQuery: Prisma.UserWhereInput = {
        deletedAt: null,
        name: { contains: q || '', mode: 'insensitive' },
      };

      const [users, count] = await this.prismaService.$transaction([
        this.prismaService.user.findMany({
          where: whereQuery,
          take: limit,
          skip: (page - 1) * limit,
        }),
        this.prismaService.user.count({
          where: whereQuery,
        }),
      ]);

      return { users, count };
    } catch (error) {
      this.logger.error(`Error in query users: `, error);
      throw error;
    }
  }

  async get(payload: Prisma.UserWhereInput): Promise<User | null> {
    try {
      return await this.prismaService.user.findFirst({
        where: {
          ...payload,
          deletedAt: null,
        },
      });
    } catch (error) {
      this.logger.error(`Error in get user: `, error);
      throw error;
    }
  }

  async create(payload: Prisma.UserCreateInput): Promise<User> {
    try {
      return await this.prismaService.user.create({
        data: {
          ...payload,
          id: generateCustomId('usr'),
        },
      });
    } catch (error) {
      this.logger.error(`Error in create user: `, error);
      throw error;
    }
  }

  async update(id: string, payload: Prisma.UserUpdateInput): Promise<User> {
    try {
      return await this.prismaService.user.update({
        where: { id },
        data: payload,
      });
    } catch (error) {
      this.logger.error(`Error in update user: `, error);
      throw error;
    }
  }

  async delete(id: string): Promise<User> {
    try {
      return await this.prismaService.user.update({
        where: { id },
        data: {
          deletedAt: new Date(),
        },
      });
    } catch (error) {
      this.logger.error(`Error in delete user: `, error);
      throw error;
    }
  }
}
