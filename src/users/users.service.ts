import { join } from 'node:path';
import { Cache } from 'cache-manager';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  Gender,
  OtpTransport,
  Prisma,
  User,
  UserMeta,
  UserRemark,
  UserStatus,
} from '@prisma/client';
import {
  StorageService,
  UserType,
  UtilsService,
  ValidatedUser,
  getAccessGuardCacheKey,
} from '@Common';
import { userConfigFactory } from '@Config';
import { PrismaService } from '../prisma';
import {
  OtpContext,
  OtpService,
  SendCodeResponse,
  VerifyCodeResponse,
} from '../otp';
import {
  CreateUserRemarkDto,
  GetUserRemarksDTO,
} from './dto/create-remarks.dto';

@Injectable()
export class UsersService {
  constructor(
    @Inject(userConfigFactory.KEY)
    private readonly config: ConfigType<typeof userConfigFactory>,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    private readonly prisma: PrismaService,
    private readonly utilsService: UtilsService,
    private readonly storageService: StorageService,
    private readonly otpService: OtpService,
  ) {}

  private getProfileImageUrl(profileImage: string): string {
    return this.storageService.getFileUrl(
      profileImage,
      this.config.profileImagePath,
    );
  }

  private hashPassword(password: string): { salt: string; hash: string } {
    const salt = this.utilsService.generateSalt(this.config.passwordSaltLength);
    const hash = this.utilsService.hashPassword(
      password,
      salt,
      this.config.passwordHashLength,
    );
    return { salt, hash };
  }

  verifyPassword(
    password: string,
    stored: { hash: string; salt: string },
  ): boolean {
    const hash = this.utilsService.hashPassword(
      password,
      stored.salt,
      this.config.passwordHashLength,
    );
    return hash === stored.hash;
  }

  private isValidUsername(username: string): boolean {
    return /^[a-z][a-z0-9_]{3,20}$/.test(username);
  }

  async isEmailExist(email: string, excludeUserId?: number): Promise<boolean> {
    return (
      (await this.prisma.user.count({
        where: {
          email: email.toLowerCase(),
          NOT: {
            id: excludeUserId,
          },
        },
      })) !== 0
    );
  }

  async isUsernameExist(
    username: string,
    excludeUserId?: number,
  ): Promise<boolean> {
    return (
      (await this.prisma.user.count({
        where: {
          username,
          NOT: {
            id: excludeUserId,
          },
        },
      })) !== 0
    );
  }

  async isMobileExist(
    mobile: string,
    excludeUserId?: number,
  ): Promise<boolean> {
    return (
      (await this.prisma.user.count({
        where: {
          mobile,
          NOT: {
            id: excludeUserId,
          },
        },
      })) !== 0
    );
  }

  async getById(userId: number): Promise<User> {
    return await this.prisma.user.findUniqueOrThrow({
      where: {
        id: userId,
      },
    });
  }

  async getByEmail(email: string): Promise<User | null> {
    return await this.prisma.user.findUnique({
      where: {
        email: email.toLowerCase(),
      },
    });
  }

  async getByMobile(mobile: string): Promise<User | null> {
    return await this.prisma.user.findUnique({
      where: {
        mobile,
      },
    });
  }

  async getMetaById(userId: number): Promise<UserMeta> {
    return await this.prisma.userMeta.findUniqueOrThrow({
      where: {
        userId,
      },
    });
  }

  async getMetaByEmail(email: string): Promise<UserMeta> {
    return await this.prisma.userMeta.findFirstOrThrow({
      where: {
        user: {
          email: email.toLowerCase(),
        },
      },
    });
  }

  async validateCredentials(
    email: string,
    password: string,
  ): Promise<ValidatedUser | false | null> {
    const user = await this.getByEmail(email);
    if (!user) return null;
    if (user.status !== UserStatus.Active) {
      throw new Error(
        'Your account has been temporarily suspended/blocked by the system. Please contact customer support for assistance',
      );
    }

    const userMeta = await this.getMetaById(user.id);
    const passwordHash = this.utilsService.hashPassword(
      password,
      userMeta.passwordSalt || '',
      userMeta.passwordHash
        ? userMeta.passwordHash.length / 2
        : this.config.passwordHashLength,
    );
    if (userMeta.passwordHash === passwordHash) {
      return {
        id: user.id,
        type: UserType.User,
      };
    }

    return false;
  }

  async create(data: {
    firstname: string;
    lastname: string;
    username?: string;
    email: string;
    dob?: Date;
    gender?: string;
    password?: string;
    dialCode?: string;
    mobile?: string;
    country?: string;
    googleId?: string;
    profileImage?: string;
  }): Promise<User> {
    if (await this.isEmailExist(data.email)) {
      throw new ConflictException('Email already exist');
    }
    if (data.mobile && (await this.isMobileExist(data.mobile))) {
      throw new ConflictException('Mobile already exist');
    }
    if (data.username && (await this.isUsernameExist(data.username))) {
      throw new ConflictException('Username already exist');
    }

    let passwordSalt = null;
    let passwordHash = null;
    if (data.password) {
      const { salt, hash } = this.hashPassword(data.password);
      passwordSalt = salt;
      passwordHash = hash;
    }

    return await this.prisma.user.create({
      data: {
        firstname: data.firstname,
        lastname: data.lastname,
        username: data.username,
        email: data.email.toLowerCase(),
        dob: data.dob,
        gender: data.gender as Gender,
        dialCode: data.dialCode,
        mobile: data.mobile,
        profileImage: data.profileImage,
        country: data.country,
        meta: {
          create: {
            passwordHash,
            passwordSalt,
            googleId: data.googleId,
          },
        },
      },
    });
  }
  //TODO: changes to be done
  async getOrCreateByGoogle(data: {
    googleId: string;
    email: string;
    firstname?: string;
    lastname?: string;
    profileImage?: string;
  }): Promise<ValidatedUser> {
    let user = await this.prisma.user.findFirst({
      where: {
        meta: {
          googleId: data.googleId,
        },
      },
    });
    if (!user) {
      const isEmailExist = await this.isEmailExist(data.email);
      if (isEmailExist) {
        user = await this.prisma.user.update({
          data: {
            meta: {
              update: {
                googleId: data.googleId,
              },
            },
          },
          where: { email: data.email.toLowerCase() },
        });
      } else {
        user = await this.create({
          firstname: data.firstname || '',
          lastname: data.lastname || '',
          email: data.email,
          profileImage: data.profileImage,
          googleId: data.googleId,
        });
      }
    }

    return {
      id: user.id,
      type: UserType.User,
    };
  }

  async getProfile(userId: number): Promise<User> {
    const user = await this.getById(userId);
    if (user.profileImage) {
      user.profileImage = this.getProfileImageUrl(user.profileImage);
    }
    return user;
  }

  async updateProfileDetails(
    data: {
      userId: number;
      username?: string;
      firstname?: string;
      lastname?: string;
      email?: string;
      dob?: Date;
      gender?: Gender;
      dialCode?: string;
      mobile?: string | null;
      country?: string;
    },
    options?: { tx?: Prisma.TransactionClient },
  ): Promise<User> {
    const prismaClient = options?.tx ? options.tx : this.prisma;

    if (data.email && (await this.isEmailExist(data.email, data.userId))) {
      throw new ConflictException('Email already exist');
    }
    // if (data.username && !this.isValidUsername(data.username)) {
    //   throw new BadRequestException('Invalid username');
    // }
    if (
      data.username &&
      (await this.isUsernameExist(data.username, data.userId))
    ) {
      throw new ConflictException('Username already exist');
    }
    if (data.mobile && (await this.isMobileExist(data.mobile, data.userId))) {
      throw new ConflictException('Mobile already exist');
    }

    return await prismaClient.user.update({
      data: {
        username: data.username,
        firstname: data.firstname,
        lastname: data.lastname,
        email: data.email && data.email.toLowerCase(),
        dob: data.dob,
        gender: data.gender,
        dialCode: data.dialCode,
        mobile: data.mobile,
        country: data.country,
      },
      where: {
        id: data.userId,
      },
    });
  }

  async updateProfileDetailsByAdministrator(data: {
    userId: number;
    username?: string;
    firstname?: string;
    lastname?: string;
    email?: string;
    dialCode?: string;
    mobile?: string;
    country?: string;
    password?: string;
  }) {
    await this.prisma.$transaction(async (tx) => {
      const user = await this.updateProfileDetails(
        {
          userId: data.userId,
          username: data.username,
          firstname: data.firstname,
          lastname: data.lastname,
          email: data.email,
          dialCode: data.dialCode,
          mobile: data.mobile,
          country: data.country,
        },
        { tx },
      );

      if (data.password) {
        const { salt, hash } = this.hashPassword(data.password);
        const passwordSalt = salt;
        const passwordHash = hash;

        await tx.userMeta.update({
          data: {
            passwordHash,
            passwordSalt,
          },
          where: {
            userId: data.userId,
          },
        });
      }

      return { user, status: true };
    });
  }

  async updateProfileImage(
    userId: number,
    profileImage: string,
  ): Promise<{ profileImage: string | null }> {
    const user = await this.getById(userId);

    return await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { profileImage },
      });

      if (user.profileImage) {
        // Remove previous profile image from storage
        await this.storageService.removeFile(
          join(this.config.profileImagePath, user.profileImage),
        );
      }
      await this.storageService.move(
        profileImage,
        this.config.profileImagePath,
      );

      return {
        profileImage: this.getProfileImageUrl(profileImage),
      };
    });
  }

  async changePassword(
    userId: number,
    oldPassword: string,
    newPassword: string,
  ): Promise<User> {
    const user = await this.getById(userId);
    const userMeta = await this.getMetaById(user.id);

    const hashedPassword = this.utilsService.hashPassword(
      oldPassword,
      userMeta.passwordSalt || '',
      userMeta.passwordHash
        ? userMeta.passwordHash.length / 2
        : this.config.passwordHashLength,
    );

    if (hashedPassword !== userMeta.passwordHash)
      throw new Error('Password does not match');

    const { salt, hash } = this.hashPassword(newPassword);
    const passwordSalt = salt;
    const passwordHash = hash;

    await this.prisma.userMeta.update({
      data: {
        passwordHash,
        passwordSalt,
      },
      where: {
        userId,
      },
    });
    return user;
  }

  async sendResetPasswordVerificationCode(email?: string, mobile?: string) {
    let user: User | null | undefined;

    if (email) user = await this.getByEmail(email);
    if (!user && mobile) user = await this.getByMobile(mobile);
    if (!user) throw new Error('User does not exist');

    const response: { email?: SendCodeResponse; mobile?: SendCodeResponse } =
      {};

    if (mobile) {
      response.mobile = await this.otpService.send({
        context: OtpContext.ResetPassword,
        target: mobile,
        transport: OtpTransport.Mobile,
      });
    }
    if (email) {
      response.email = await this.otpService.send({
        context: OtpContext.ResetPassword,
        target: email,
        transport: OtpTransport.Email,
        transportParams: {
          username: user.firstname.concat(' ', user.lastname),
        },
      });
    }

    return response;
  }

  async resetPassword(
    mobile: string,
    code: string,
    newPassword: string,
  ): Promise<User> {
    // Get user
    let user: User | null | undefined;
    if (mobile) {
      user = await this.getByMobile(mobile);
    }
    if (!user) throw new BadRequestException('User not found');

    // Validate code
    let response: VerifyCodeResponse | null | undefined;

    if (mobile)
      response = await this.otpService.verify(
        code,
        mobile,
        OtpTransport.Mobile,
      );
    // if (email)
    //   response = await this.otpService.verify(code, email, OtpTransport.Email);
    if (!response) throw new BadRequestException('Invalid email or mobile');
    if (response.status === false)
      throw new BadRequestException('Incorrect verification code');

    // Reset password
    const { salt: passwordSalt, hash: passwordHash } =
      this.hashPassword(newPassword);

    const userMeta = await this.prisma.userMeta.findUnique({
      where: { userId: user.id },
      select: { passwordHash: true, passwordSalt: true },
    });

    if (!userMeta?.passwordHash || !userMeta.passwordSalt) {
      throw new Error('Missing password data');
    }

    const isSamePassword = this.verifyPassword(newPassword, {
      hash: userMeta.passwordHash,
      salt: userMeta.passwordSalt,
    });

    if (isSamePassword) {
      throw new BadRequestException(
        'New password cannot be the same as current password',
      );
    }

    await this.prisma.userMeta.update({
      data: {
        passwordSalt,
        passwordHash,
      },
      where: { userId: user.id },
    });
    return user;
  }

  async getAll(options?: {
    search?: string;
    skip?: number;
    take?: number;
    toDate?: string;
    fromDate?: string;
  }): Promise<{
    count: number;
    skip: number;
    take: number;
    data: User[];
  }> {
    const search = options?.search?.trim();
    const pagination = { skip: options?.skip || 0, take: options?.take || 10 };
    const where: Prisma.UserWhereInput = {};
    if (search) {
      const buildSearchFilter = (search: string): Prisma.UserWhereInput[] => [
        {
          firstname: {
            contains: search,
            mode: 'insensitive',
          },
        },
        {
          lastname: {
            contains: search,
            mode: 'insensitive',
          },
        },
        {
          username: {
            contains: search,
            mode: 'insensitive',
          },
        },
        {
          email: {
            contains: search,
            mode: 'insensitive',
          },
        },
        {
          mobile: {
            contains: search,
            mode: 'insensitive',
          },
        },
      ];
      const parts = search.split(' ');

      if (parts.length !== 0) {
        where.AND = parts
          .filter((part) => part.trim())
          .map((part) => ({
            OR: buildSearchFilter(part.trim()),
          }));
      }
    }

    // Add date range filter if provided
    if (options?.fromDate || options?.toDate) {
      where.createdAt = {
        ...(options?.fromDate && { gte: new Date(options?.fromDate) }),
        ...(options?.toDate && { lte: new Date(options?.toDate) }),
      };
    }

    const totalUsers = await this.prisma.user.count({
      where,
    });
    const users = await this.prisma.user.findMany({
      where,
      orderBy: [
        { createdAt: Prisma.SortOrder.desc },
        { id: Prisma.SortOrder.desc },
      ],
      skip: pagination.skip,
      take: pagination.take,
    });
    const response = await this.utilsService.batchable(users, async (user) => {
      return {
        ...user,
        profileImage: user.profileImage
          ? this.getProfileImageUrl(user.profileImage)
          : null,
      };
    });

    return {
      count: totalUsers,
      skip: pagination.skip,
      take: pagination.take,
      data: response,
    };
  }

  // Admin Permission Only

  async setStatus(userId: number, status: UserStatus): Promise<User> {
    await this.cacheManager.del(
      getAccessGuardCacheKey({ id: userId, type: UserType.User }),
    );
    return await this.prisma.user.update({
      data: { status },
      where: {
        id: userId,
      },
    });
  }

  async resetUserPassword(
    userId: number,
    newPassword: string,
    confirmPassword: string,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new BadRequestException('User not found');
    }

    // Prevent using the same password again
    const isNotMatchedPassword = confirmPassword !== newPassword;

    if (isNotMatchedPassword) {
      throw new BadRequestException(
        'New password must be Match from the Confirm password',
      );
    }

    // Generate new salt and hash
    const { salt: newSalt, hash: newHash } = this.hashPassword(newPassword);

    await this.prisma.userMeta.update({
      where: { userId },
      data: {
        passwordSalt: newSalt,
        passwordHash: newHash,
      },
    });
  }

  async setUserRemark(
    userId: number,
    data: CreateUserRemarkDto,
  ): Promise<void> {
    await this.prisma.userRemark.create({
      data: {
        userId,
        text: data.remark,
      },
    });
  }

  async deleteUserRemark(userId: number, remarkId: number): Promise<void> {
    if (!userId || !remarkId) {
      throw new BadRequestException('Both userId and remarkId are required');
    }

    const result = await this.prisma.userRemark.delete({
      where: {
        id: remarkId,
        userId: userId,
      },
    });

    if (!result) {
      throw new NotFoundException(
        `No remark found with id ${remarkId} for user ${userId}`,
      );
    }
  }

  async getUserRemarks(
    userId: number,
    query: GetUserRemarksDTO,
  ): Promise<{ remarks: UserRemark[]; total: number; status: boolean }> {
    if (!userId) {
      throw new BadRequestException('userId is required');
    }

    const { fromDate, toDate, skip = 0, take = 10 } = query;

    const filter = {
      userId,
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate && { gte: new Date(fromDate) }),
              ...(toDate && { lte: new Date(toDate) }),
            },
          }
        : {}),
    };

    const [remarks, total] = await this.prisma.$transaction([
      this.prisma.userRemark.findMany({
        where: filter,
        orderBy: {
          createdAt: 'desc',
        },
        skip,
        take,
      }),
      this.prisma.userRemark.count({ where: filter }),
    ]);

    return { remarks, total, status: true };
  }
}
