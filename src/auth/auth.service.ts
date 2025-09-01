import { BadRequestException, Injectable } from '@nestjs/common';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { OtpTransport, User } from '@prisma/client';
import { JwtPayload, UserType } from '@Common';
import { SendCodeRequestType } from './dto';
import { UsersService } from '../users';
import {
  OtpContext,
  OtpService,
  SendCodeResponse,
  VerifyCodeResponse,
} from '../otp';

export type ValidAuthResponse = {
  accessToken: string;
  type: UserType;
};

export type InvalidVerifyCodeResponse = {
  mobile: VerifyCodeResponse;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    private readonly otpService: OtpService,
  ) {}

  private generateJwt(payload: JwtPayload, options?: JwtSignOptions): string {
    return this.jwtService.sign(payload, options);
  }

  async sendCode(
    target: string,
    transport: OtpTransport,
    type: SendCodeRequestType,
    email: string,
    username: string,
  ): Promise<SendCodeResponse> {
    if (type === SendCodeRequestType.Register) {
      // if (
      //   transport === OtpTransport.Email &&
      //   (await this.usersService.isEmailExist(target))
      // ) {
      //   throw new Error('Email already in use');
      // }
      // if (
      //   transport === OtpTransport.Mobile &&
      //   (await this.usersService.isMobileExist(target))
      // ) {
      //   throw new Error('Mobile already in use');
      // }
      const [mobileExists, emailExists, usernameExists] = await Promise.all([
        transport === OtpTransport.Mobile
          ? this.usersService.isMobileExist(target)
          : Promise.resolve(false),
        email ? this.usersService.isEmailExist(email) : Promise.resolve(false),
        username
          ? this.usersService.isUsernameExist(username)
          : Promise.resolve(false),
      ]);

      const errors = [];

      if (mobileExists) errors.push('Mobile already in use');
      if (emailExists) errors.push('Email already exists');
      if (usernameExists) errors.push('Username already exists');

      if (errors.length > 0) {
        throw new BadRequestException(errors.join(', '));
      }

      return await this.otpService.send({
        context: OtpContext.Register,
        target,
        ...(transport === OtpTransport.Email
          ? {
              transport,
              transportParams: {
                username: 'User',
              },
            }
          : { transport }),
      });
    }

    throw new BadRequestException('Unknown send code request type found');
  }

  async login(userId: number, type: UserType): Promise<ValidAuthResponse> {
    return {
      accessToken: this.generateJwt({
        sub: userId,
        type,
      }),
      type,
    };
  }

  async registerUser(data: {
    firstname: string;
    lastname: string;
    username: string;
    email: string;
    dob: Date;
    gender: string;
    password: string;
    dialCode?: string;
    mobile: string;
    country: string;
    mobileVerificationCode: string;
  }): Promise<InvalidVerifyCodeResponse | ValidAuthResponse> {
    const [verifyMobileOtpResponse] = await Promise.all([
      // this.otpService.verify(
      //   data.emailVerificationCode,
      //   data.email,
      //   OtpTransport.Email,
      // ),
      data.mobile &&
        this.otpService.verify(
          data.mobileVerificationCode || '',
          data.mobile,
          OtpTransport.Mobile,
        ),
    ]);
    if (verifyMobileOtpResponse && !verifyMobileOtpResponse.status) {
      return {
        mobile: verifyMobileOtpResponse || undefined,
      };
    }

    const user = await this.usersService.create({
      firstname: data.firstname,
      lastname: data.lastname,
      username: data.username,
      email: data.email,
      dob: data.dob,
      gender: data.gender,
      password: data.password,
      dialCode: data.dialCode,
      mobile: data.mobile,
      country: data.country,
    });
    return {
      accessToken: this.generateJwt({
        sub: user.id,
        type: UserType.User,
      }),
      type: UserType.User,
    };
  }

  async verifyOtp(code: string, mobile: string): Promise<VerifyCodeResponse> {
    return await this.otpService.verify(code, mobile, OtpTransport.Mobile);
  }

  async forgotPassword(
    email?: string,
    mobile?: string,
  ): Promise<{ email?: SendCodeResponse; mobile?: SendCodeResponse }> {
    return await this.usersService.sendResetPasswordVerificationCode(
      email,
      mobile,
    );
  }

  async resetPassword(
    mobile: string,
    code: string,
    newPassword: string,
  ): Promise<User> {
    return await this.usersService.resetPassword(mobile, code, newPassword);
  }
}
