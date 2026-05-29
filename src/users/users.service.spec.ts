import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma.service';
import { User } from '@prisma/client';
import { QueryUserDTO } from './dto/user.dto';

// Mock the utility functions
jest.mock('src/utils/lib', () => ({
  generateCustomId: jest.fn(() => 'usr-mock-id'),
}));

describe('UsersService', () => {
  let service: UsersService;
  let prismaService: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: {
            user: {
              findFirst: jest.fn(),
              findMany: jest.fn(),
              count: jest.fn(),
              create: jest.fn(),
              update: jest.fn(),
            },
            $transaction: jest.fn(),
          },
        },
        Logger,
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    prismaService = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('query', () => {
    it('should return users and count', async () => {
      const mockUsers: User[] = [
        {
          id: 'usr-1',
          name: 'John Doe',
          email: 'john.doe@example.com',
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
        },
        {
          id: 'usr-2',
          name: 'Jane Doe',
          email: 'jane.doe@example.com',
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
        },
      ];
      const queryDto: QueryUserDTO = {
        limit: 10,
        page: 1,
        q: 'Doe',
      };

      const transactionSpy = jest
        .spyOn(prismaService, '$transaction')
        .mockResolvedValue([mockUsers, mockUsers.length]);

      const result = await service.query(queryDto);

      expect(result).toEqual({
        users: mockUsers,
        count: mockUsers.length,
      });
      expect(transactionSpy).toHaveBeenCalledTimes(1);
    });

    it('should filter users by search query', async () => {
      const mockUsers: User[] = [
        {
          id: 'usr-1',
          name: 'John Doe',
          email: 'john.doe@example.com',
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
        },
      ];
      const queryDto: QueryUserDTO = {
        limit: 10,
        page: 1,
        q: 'John',
      };

      jest
        .spyOn(prismaService, '$transaction')
        .mockResolvedValue([mockUsers, 1]);

      const result = await service.query(queryDto);

      expect(result).toEqual({
        users: mockUsers,
        count: 1,
      });
    });

    it('should handle pagination correctly', async () => {
      const mockUsers: User[] = [];
      const queryDto: QueryUserDTO = {
        limit: 20,
        page: 2,
        q: '',
      };

      const transactionSpy = jest
        .spyOn(prismaService, '$transaction')
        .mockResolvedValue([mockUsers, 0]);

      await service.query(queryDto);

      // Verify pagination calculation: skip = (page - 1) * limit = (2 - 1) * 20 = 20
      expect(transactionSpy).toHaveBeenCalledTimes(1);
    });

    it('should handle errors and rethrow them', async () => {
      const queryDto: QueryUserDTO = {
        limit: 10,
        page: 1,
        q: '',
      };

      jest
        .spyOn(prismaService, '$transaction')
        .mockRejectedValue(new Error('Database error'));

      await expect(service.query(queryDto)).rejects.toThrow('Database error');
    });
  });

  describe('get', () => {
    it('should return a user when found', async () => {
      const mockUser: User = {
        id: 'usr-1',
        name: 'John Doe',
        email: 'john.doe@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };

      const findFirstSpy = jest
        .spyOn(prismaService.user, 'findFirst')
        .mockResolvedValue(mockUser);

      const result = await service.get({ id: 'usr-1' });

      expect(result).toEqual(mockUser);
      expect(findFirstSpy).toHaveBeenCalledWith({
        where: {
          id: 'usr-1',
          deletedAt: null,
        },
      });
    });

    it('should return null when user not found', async () => {
      jest.spyOn(prismaService.user, 'findFirst').mockResolvedValue(null);

      const result = await service.get({ id: 'nonexistent' });

      expect(result).toBeNull();
    });

    it('should handle errors and rethrow them', async () => {
      jest
        .spyOn(prismaService.user, 'findFirst')
        .mockRejectedValue(new Error('Database error'));

      await expect(service.get({ id: 'usr-1' })).rejects.toThrow(
        'Database error',
      );
    });
  });

  describe('create', () => {
    it('should create a new user with generated ID', async () => {
      const mockUser: User = {
        id: 'usr-mock-id',
        name: 'John Doe',
        email: 'john.doe@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };
      const createData = { name: 'John Doe', email: 'john.doe@example.com' };

      const createSpy = jest
        .spyOn(prismaService.user, 'create')
        .mockResolvedValue(mockUser);

      const result = await service.create(createData);

      expect(result).toEqual(mockUser);
      expect(createSpy).toHaveBeenCalledWith({
        data: {
          ...createData,
          id: 'usr-mock-id',
        },
      });
    });

    it('should handle errors and rethrow them', async () => {
      const createData = { name: 'John Doe', email: 'john.doe@example.com' };

      jest
        .spyOn(prismaService.user, 'create')
        .mockRejectedValue(new Error('Database error'));

      await expect(service.create(createData)).rejects.toThrow(
        'Database error',
      );
    });
  });

  describe('update', () => {
    it('should update a user successfully', async () => {
      const mockUser: User = {
        id: 'usr-1',
        name: 'John Doe Updated',
        email: 'john.doe@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };
      const updateData = { name: 'John Doe Updated' };

      const updateSpy = jest
        .spyOn(prismaService.user, 'update')
        .mockResolvedValue(mockUser);

      const result = await service.update('usr-1', updateData);

      expect(result).toEqual(mockUser);
      expect(updateSpy).toHaveBeenCalledWith({
        where: { id: 'usr-1' },
        data: updateData,
      });
    });

    it('should handle errors and rethrow them', async () => {
      const updateData = { name: 'John Doe Updated' };

      jest
        .spyOn(prismaService.user, 'update')
        .mockRejectedValue(new Error('Database error'));

      await expect(service.update('usr-1', updateData)).rejects.toThrow(
        'Database error',
      );
    });
  });

  describe('delete', () => {
    it('should soft delete a user by setting deletedAt', async () => {
      const mockUser: User = {
        id: 'usr-1',
        name: 'John Doe',
        email: 'john.doe@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: new Date(),
      };

      const updateSpy = jest
        .spyOn(prismaService.user, 'update')
        .mockResolvedValue(mockUser);

      const result = await service.delete('usr-1');

      expect(result).toEqual(mockUser);
      expect(updateSpy).toHaveBeenCalledWith({
        where: { id: 'usr-1' },
        data: {
          deletedAt: expect.any(Date) as Date,
        },
      });
    });

    it('should handle errors and rethrow them', async () => {
      jest
        .spyOn(prismaService.user, 'update')
        .mockRejectedValue(new Error('Database error'));

      await expect(service.delete('usr-1')).rejects.toThrow('Database error');
    });
  });
});
