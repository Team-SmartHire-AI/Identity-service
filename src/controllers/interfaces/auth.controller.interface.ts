import type { Request, Response } from 'express';

export interface IAuthController {
  me(req: Request, res: Response): Promise<void>;
  register(req: Request, res: Response): Promise<void>;
  registerRecruiter(req: Request, res: Response): Promise<void>;
  loginAdmin(req: Request, res: Response): Promise<void>;
  login(req: Request, res: Response): Promise<void>;
  refresh(req: Request, res: Response): Promise<void>;
  logout(req: Request, res: Response): Promise<void>;
  verifyOtp(req: Request, res: Response): Promise<void>;
  resendOtp(req: Request, res: Response): Promise<void>;
  forgotPassword(req: Request, res: Response): Promise<void>;
  resetPassword(req: Request, res: Response): Promise<void>;
}
