import { Router } from 'express';
import type { IHealthController } from '../controllers/interfaces/health.controller.interface.js';

export function createHealthRouter(healthController: IHealthController): Router {
  const router = Router();

  router.get('/', healthController.getHealth);

  return router;
}
