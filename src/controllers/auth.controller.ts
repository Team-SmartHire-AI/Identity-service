import { setRefreshTokenCookie } from '../utils/refresh-cookie.js';
import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { AUTH_COOKIE_CONFIG, HTTP_STATUS, RESPONSE_MESSAGES } from '../constants/index.js';
import type {
  ForgotPasswordRequestDto,
  LoginRequestDto,
  LogoutRequestDto,
  RegisterRequestDto,
  ResendOtpRequestDto,
  ResetPasswordRequestDto,
  RecruiterRegisterRequestDto,
  VerifyOtpRequestDto,
} from '../dtos/auth.dto.js';
import { AppError } from '../errors/app.error.js';
import type { CurrentUserLookup } from '../services/current-user.service.js';
import type { IAdminLoginService } from '../services/admin-login.service.js';
import type { IAuthService } from '../services/interfaces/auth.service.interface.js';
import type { IAuthController } from './interfaces/auth.controller.interface.js';
import { sendSuccess } from '../utils/api-response.js';
import { extractCookieValue } from '../utils/request.util.js';

function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) {
    return null;
  }

  const [scheme, token] = authorizationHeader.trim().split(/\s+/, 2);
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    return null;
  }

  return token;
}

export class AuthController implements IAuthController {
  constructor(
    private readonly authService: IAuthService,
    private readonly adminLogin: IAdminLoginService,
    private readonly currentUser: CurrentUserLookup,
  ) {}

  public readonly me = async (req: Request, res: Response): Promise<void> => {
    res.set('Cache-Control', 'no-store');
    const bearer = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '');
    if (!bearer) throw AppError.unauthorized(RESPONSE_MESSAGES.AUTHENTICATION_REQUIRED);
    const user = await this.currentUser(bearer[1]);
    sendSuccess(res, HTTP_STATUS.OK, 'Authenticated user retrieved successfully', user);
  };

  public readonly register = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.register(req.body as RegisterRequestDto);
    sendSuccess(res, HTTP_STATUS.CREATED, RESPONSE_MESSAGES.REGISTER_SUCCESS, result);
  };

  public readonly registerRecruiter = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.registerRecruiter(
      req.body as RecruiterRegisterRequestDto,
    );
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

  public readonly loginAdmin = async (req: Request, res: Response): Promise<void> => {
    const result = await this.adminLogin.login(req.body as LoginRequestDto);
    setRefreshTokenCookie(res, result.refreshToken, result.refreshTokenMaxAgeMs);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.LOGIN_SUCCESS, result.response);
  };

  public readonly login = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.login(req.body as LoginRequestDto);
    setRefreshTokenCookie(res, result.refreshToken, result.refreshTokenMaxAgeMs);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.LOGIN_SUCCESS, result.response);
  };

  public readonly refresh = async (req: Request, res: Response): Promise<void> => {
    const refreshToken = extractCookieValue(
      req.header('cookie'),
      AUTH_COOKIE_CONFIG.REFRESH_TOKEN_NAME,
    );
    const result = await this.authService.refreshToken(refreshToken);
    setRefreshTokenCookie(res, result.refreshToken, result.refreshTokenMaxAgeMs);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.REFRESH_SUCCESS, result.response);
  };

  public readonly logout = async (req: Request, res: Response): Promise<void> => {
    const refreshToken = extractCookieValue(
      req.header('cookie'),
      AUTH_COOKIE_CONFIG.REFRESH_TOKEN_NAME,
    );
    const accessToken = extractBearerToken(req.header('authorization'));
    const body = req.body as LogoutRequestDto | undefined;

    await this.authService.logout({
      refreshToken,
      accessToken,
      allSessions: Boolean(body?.allSessions),
    });

    res.clearCookie(AUTH_COOKIE_CONFIG.REFRESH_TOKEN_NAME, {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: AUTH_COOKIE_CONFIG.SAME_SITE,
      path: AUTH_COOKIE_CONFIG.PATH,
    });

    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.LOGOUT_SUCCESS, null);
  };

  public readonly forgotPassword = async (req: Request, res: Response): Promise<void> => {
    await this.authService.forgotPassword(req.body as ForgotPasswordRequestDto);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.FORGOT_PASSWORD_SUCCESS, null);
  };

  public readonly resetPassword = async (req: Request, res: Response): Promise<void> => {
    await this.authService.resetPassword(req.body as ResetPasswordRequestDto);
    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.PASSWORD_RESET_SUCCESS, null);
  };
}
