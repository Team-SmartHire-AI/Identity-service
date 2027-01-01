import type { Request, Response } from 'express';

export interface IResumeController {
  getRules(req: Request, res: Response): Promise<void>;
  listResumes(req: Request, res: Response): Promise<void>;
  uploadResume(req: Request, res: Response): Promise<void>;
  replaceResume(req: Request, res: Response): Promise<void>;
  activateResume(req: Request, res: Response): Promise<void>;
  deleteResume(req: Request, res: Response): Promise<void>;
  downloadResume(req: Request, res: Response): Promise<void>;
}
