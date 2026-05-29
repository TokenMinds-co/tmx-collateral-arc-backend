import { Test, TestingModule } from '@nestjs/testing';
import { HttpStatus, NotFoundException } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { BaseQueryDTO } from 'src/utils/dto';
import { CreateUserDTO, UpdateUserDTO } from './dto/user.dto';
import { User } from '@prisma/client';

describe('UsersController', () => {
  let controller: UsersController;
  let service: UsersService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        {
          provide: UsersService,
          useValue: {
            query: jest.fn(),
            get: jest.fn(),
            create: jest.fn(),
            update: jest.fn(),
            delete: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
    service = module.get<UsersService>(UsersService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('query', () => {
    it('should return users with metadata', async () => {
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
      const query: BaseQueryDTO = {
        limit: 10,
        page: 1,
        q: 'Doe',
      };

      const querySpy = jest.spyOn(service, 'query').mockResolvedValue({
        users: mockUsers,
        count: mockUsers.length,
      });

      const result = await controller.query(query);

      expect(result).toEqual({
        success: true,
        message: 'Users retrieved successfully',
        metadata: {
          limit: query.limit,
          page: query.page,
          count: mockUsers.length,
        },
        data: { users: mockUsers },
        statusCode: HttpStatus.OK,
      });
      expect(querySpy).toHaveBeenCalledWith(query);
    });

    it('should handle empty results', async () => {
      const query: BaseQueryDTO = {
        limit: 10,
        page: 1,
        q: 'nonexistent',
      };

      const querySpy = jest.spyOn(service, 'query').mockResolvedValue({
        users: [],
        count: 0,
      });

      const result = await controller.query(query);

      expect(result).toEqual({
        success: true,
        message: 'Users retrieved successfully',
        metadata: {
          limit: query.limit,
          page: query.page,
          count: 0,
        },
        data: { users: [] },
        statusCode: HttpStatus.OK,
      });
      expect(querySpy).toHaveBeenCalledWith(query);
    });
  });

  describe('get', () => {
    it('should return a user by id', async () => {
      const mockUser: User = {
        id: 'usr-1',
        name: 'John Doe',
        email: 'john.doe@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };

      const getSpy = jest.spyOn(service, 'get').mockResolvedValue(mockUser);

      const result = await controller.get('usr-1');

      expect(result).toEqual({
        success: true,
        message: 'User retrieved successfully',
        data: mockUser,
        statusCode: HttpStatus.OK,
      });
      expect(getSpy).toHaveBeenCalledWith({ id: 'usr-1' });
    });

    it('should throw NotFoundException when user not found', async () => {
      const getSpy = jest.spyOn(service, 'get').mockResolvedValue(null);

      await expect(controller.get('nonexistent-id')).rejects.toThrow(
        NotFoundException,
      );
      expect(getSpy).toHaveBeenCalledWith({ id: 'nonexistent-id' });
    });
  });

  describe('createUser', () => {
    it('should create a new user', async () => {
      const createUserDto: CreateUserDTO = {
        name: 'John Doe',
        email: 'john.doe@example.com',
      };
      const mockUser: User = {
        id: 'usr-1',
        name: 'John Doe',
        email: 'john.doe@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };

      const createSpy = jest
        .spyOn(service, 'create')
        .mockResolvedValue(mockUser);

      const result = await controller.createUser(createUserDto);

      expect(result).toEqual({
        success: true,
        message: 'User created successfully',
        data: mockUser,
        statusCode: HttpStatus.CREATED,
      });
      expect(createSpy).toHaveBeenCalledWith(createUserDto);
    });
  });

  describe('updateUser', () => {
    it('should update an existing user', async () => {
      const updateUserDto: UpdateUserDTO = {
        name: 'Jane Doe Updated',
      };
      const existingUser: User = {
        id: 'usr-1',
        name: 'Jane Doe',
        email: 'jane.doe@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };
      const updatedUser: User = {
        ...existingUser,
        name: 'Jane Doe Updated',
        updatedAt: new Date(),
      };

      const getSpy = jest.spyOn(service, 'get').mockResolvedValue(existingUser);
      const updateSpy = jest
        .spyOn(service, 'update')
        .mockResolvedValue(updatedUser);

      const result = await controller.updateUser('usr-1', updateUserDto);

      expect(result).toEqual({
        success: true,
        message: 'User updated successfully',
        data: updatedUser,
        statusCode: HttpStatus.OK,
      });
      expect(getSpy).toHaveBeenCalledWith({ id: 'usr-1' });
      expect(updateSpy).toHaveBeenCalledWith('usr-1', updateUserDto);
    });

    it('should throw NotFoundException when user to update not found', async () => {
      const updateUserDto: UpdateUserDTO = {
        name: 'Jane Doe Updated',
      };

      const getSpy = jest.spyOn(service, 'get').mockResolvedValue(null);
      const updateSpy = jest.spyOn(service, 'update');

      await expect(
        controller.updateUser('nonexistent-id', updateUserDto),
      ).rejects.toThrow(NotFoundException);
      expect(getSpy).toHaveBeenCalledWith({ id: 'nonexistent-id' });
      expect(updateSpy).not.toHaveBeenCalled();
    });
  });

  describe('deleteUser', () => {
    it('should soft delete a user', async () => {
      const existingUser: User = {
        id: 'usr-1',
        name: 'John Doe',
        email: 'john.doe@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };
      const deletedUser: User = {
        ...existingUser,
        deletedAt: new Date(),
        updatedAt: new Date(),
      };

      const getSpy = jest.spyOn(service, 'get').mockResolvedValue(existingUser);
      const deleteSpy = jest
        .spyOn(service, 'delete')
        .mockResolvedValue(deletedUser);

      const result = await controller.deleteUser('usr-1');

      expect(result).toEqual({
        success: true,
        message: 'User deleted successfully',
        data: deletedUser,
        statusCode: HttpStatus.OK,
      });
      expect(getSpy).toHaveBeenCalledWith({ id: 'usr-1' });
      expect(deleteSpy).toHaveBeenCalledWith('usr-1');
    });

    it('should throw NotFoundException when user to delete not found', async () => {
      const getSpy = jest.spyOn(service, 'get').mockResolvedValue(null);
      const deleteSpy = jest.spyOn(service, 'delete');

      await expect(controller.deleteUser('nonexistent-id')).rejects.toThrow(
        NotFoundException,
      );
      expect(getSpy).toHaveBeenCalledWith({ id: 'nonexistent-id' });
      expect(deleteSpy).not.toHaveBeenCalled();
    });
  });
});
