import type { Request, Response } from 'express';

export interface IAdminCompanyController {
  listCompanies(req: Request, res: Response): Promise<void>;
  getCompanyById(req: Request, res: Response): Promise<void>;
  updateCompanyStatus(req: Request, res: Response): Promise<void>;
  deleteCompany(req: Request, res: Response): Promise<void>;
}
