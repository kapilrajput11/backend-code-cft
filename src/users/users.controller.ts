import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiParam, ApiTags } from '@nestjs/swagger';
import { UserRemark, UserStatus } from '@prisma/client';
import {
  AuthenticatedRequest,
  BaseController,
  JwtAuthGuard,
  RolesGuard,
  UserType,
  Roles,
  AccessGuard,
} from '@Common';
import { UsersService } from './users.service';
import {
  ChangePasswordRequestDto,
  GetUsersRequestDto,
  ResetPasswordRequestDto,
  UpdateProfileDetailsRequestDto,
  UpdateProfileImageRequestDto,
  UpdateUserProfileRequestDto,
} from './dto';
import {
  CreateUserRemarkDto,
  GetUserRemarksDTO,
} from './dto/create-remarks.dto';

@ApiTags('User')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AccessGuard)
@Controller('users')
export class UsersController extends BaseController {
  constructor(private readonly usersService: UsersService) {
    super();
  }

  @Roles(UserType.Admin)
  @UseGuards(RolesGuard)
  @Get()
  async getUsers(@Query() query: GetUsersRequestDto) {
    return await this.usersService.getAll({
      search: query.search,
      skip: query.skip,
      take: query.take,
      toDate: query.toDate,
      fromDate: query.fromDate,
    });
  }

  @Get('me')
  async getProfile(@Req() req: AuthenticatedRequest) {
    const ctx = this.getContext(req);
    return await this.usersService.getProfile(ctx.user.id);
  }

  @Patch('me')
  async updateProfileDetails(
    @Req() req: AuthenticatedRequest,
    @Body() data: UpdateProfileDetailsRequestDto,
  ) {
    const ctx = this.getContext(req);
    const hasAnyMobileField = data.mobile || data.dialCode || data.country;

    if (
      hasAnyMobileField &&
      (!data.mobile || !data.dialCode || !data.country)
    ) {
      throw new BadRequestException(
        'Mobile, dial code, and country must all be provided together.',
      );
    }

    await this.usersService.updateProfileDetails({
      userId: ctx.user.id,
      username: data.username,
      firstname: data.firstname,
      lastname: data.lastname,
      email: data.email,
      dob: data.dob,
      gender: data.gender,
      dialCode: data.dialCode,
      mobile: data.mobile === '' ? null : data.mobile,
      country: data.country,
    });
    return { status: 'success' };
  }

  @Roles(UserType.Admin)
  @UseGuards(RolesGuard)
  @Get(':userId')
  async getUserProfile(@Param('userId', ParseIntPipe) userId: number) {
    return await this.usersService.getProfile(userId);
  }

  @Roles(UserType.Admin)
  @UseGuards(RolesGuard)
  @Patch(':userId')
  async updateUserProfileDetails(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() data: UpdateUserProfileRequestDto,
  ) {
    return await this.usersService.updateProfileDetailsByAdministrator({
      userId,
      username: data.username,
      firstname: data.firstname,
      lastname: data.lastname,
      email: data.email,
      dialCode: data.dialCode,
      mobile: data.mobile,
      country: data.country,
      password: data.password,
    });
  }

  @Post('me/profile-image')
  updateProfileImage(
    @Req() req: AuthenticatedRequest,
    @Body() data: UpdateProfileImageRequestDto,
  ) {
    const ctx = this.getContext(req);
    return this.usersService.updateProfileImage(ctx.user.id, data.profileImage);
  }

  @Post('me/change-password')
  async changePassword(
    @Req() req: AuthenticatedRequest,
    @Body() data: ChangePasswordRequestDto,
  ) {
    if (data.newPassword == data.oldPassword)
      throw new Error('New password cannot be the same as current password');

    const ctx = this.getContext(req);
    await this.usersService.changePassword(
      ctx.user.id,
      data.oldPassword,
      data.newPassword,
    );
    return { status: true };
  }

  // Admin Permission Only

  @Roles(UserType.Admin)
  @UseGuards(RolesGuard)
  @Post('/reset-user-password')
  async resetUserPassword(
    @Req() req: AuthenticatedRequest,
    @Body() data: ResetPasswordRequestDto,
  ) {
    await this.usersService.resetUserPassword(
      data.userId,
      data.newPassword,
      data.confirmPassword,
    );
    return {
      status: true,
      message: 'User password reset successfully',
    };
  }

  @Roles(UserType.Admin)
  @UseGuards(RolesGuard)
  @Post('remarks/:userId')
  async createRemark(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() data: CreateUserRemarkDto,
  ) {
    await this.usersService.setUserRemark(userId, data);
    return { status: true };
  }

  @Roles(UserType.Admin)
  @UseGuards(RolesGuard)
  @Get('remarks/:userId')
  async fetchRemarksByUserId(
    @Param('userId', ParseIntPipe) userId: number,
    @Query() query: GetUserRemarksDTO,
  ) {
    const remarks = await this.usersService.getUserRemarks(userId, query);
    return remarks;
  }

  @Roles(UserType.Admin)
  @UseGuards(RolesGuard)
  @Delete('/user/:userId/remark/:remarkId')
  async deleteUserRemark(
    @Param('userId', ParseIntPipe) userId: number,
    @Param('remarkId', ParseIntPipe) remarkId: number,
  ) {
    await this.usersService.deleteUserRemark(userId, remarkId);
    return {
      status: true,
      message: `Remark ${remarkId} for user ${userId} deleted`,
    };
  }

  @ApiParam({ name: 'status', enum: UserStatus })
  @Roles(UserType.Admin)
  @UseGuards(RolesGuard)
  @Post(':userId/:status')
  async setUserStatus(
    @Param('userId', ParseIntPipe) userId: number,
    @Param('status', new ParseEnumPipe(UserStatus)) status: UserStatus,
  ) {
    await this.usersService.setStatus(userId, status);
    return { status: true };
  }
}
