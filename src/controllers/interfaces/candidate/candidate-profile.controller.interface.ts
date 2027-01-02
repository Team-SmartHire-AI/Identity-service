import type { Request, Response } from 'express';

export interface ICandidateProfileController {
  getProfile(req: Request, res: Response): Promise<void>;
  createProfile(req: Request, res: Response): Promise<void>;
  updateProfile(req: Request, res: Response): Promise<void>;
}
