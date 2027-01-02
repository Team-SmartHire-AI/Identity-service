import type { Request, Response } from 'express';

export interface ICandidateProfileController {
  getProfile(req: Request, res: Response): Promise<void>;
  createProfile(req: Request, res: Response): Promise<void>;
  updateProfile(req: Request, res: Response): Promise<void>;
  addExperience(req: Request, res: Response): Promise<void>;
  updateExperience(req: Request, res: Response): Promise<void>;
  deleteExperience(req: Request, res: Response): Promise<void>;
  addEducation(req: Request, res: Response): Promise<void>;
  updateEducation(req: Request, res: Response): Promise<void>;
  deleteEducation(req: Request, res: Response): Promise<void>;
}
