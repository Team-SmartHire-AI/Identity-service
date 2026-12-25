import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { AUTH_COOKIE_CONFIG, HTTP_STATUS, RESPONSE_MESSAGES } from '../constants/index.js';
import type {
  LoginRequestDto,
  RecruiterRegisterRequestDto,
  RegisterRequestDto,
  ResendOtpRequestDto,
  VerifyOtpRequestDto,
} from '../dtos/auth.dto.js';
import type { IAuthService } from '../services/interfaces/auth.service.interface.js';
import { sendSuccess } from '../utils/api-response.js';

export class AuthController {
  constructor(private readonly authService: IAuthService) {}

  public readonly register = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.register(req.body as RegisterRequestDto);
    sendSuccess(res, HTTP_STATUS.CREATED, RESPONSE_MESSAGES.REGISTER_SUCCESS, result);
  };

  public readonly registerRecruiter = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.registerRecruiter(req.body as RecruiterRegisterRequestDto,);
    sendSuccess(res, HTTP_STATUS.CREATED, RESPONSE_MESSAGES.REGISTER_SUCCESS, result);
  };

  public readonly verifyOtp = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.verifyOtp(req.body as VerifyOtpRequestDto);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.OTP_VERIFIED_SUCCESS, result);
  };

  public readonly resendOtp = async (req: Request, res: Response): Promise<void> => {
    await this.authService.resendOtp(req.body as ResendOtpRequestDto);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.OTP_RESEND_SUCCESS, null);
  };

  public readonly login = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.login(req.body as LoginRequestDto);

    res.cookie(AUTH_COOKIE_CONFIG.REFRESH_TOKEN_NAME, result.refreshToken, {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: AUTH_COOKIE_CONFIG.SAME_SITE,
      path: AUTH_COOKIE_CONFIG.PATH,
      maxAge: result.refreshTokenMaxAgeMs,
    });

    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.LOGIN_SUCCESS, result.response);
  };
}
