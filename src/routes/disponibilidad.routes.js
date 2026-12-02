import { Router } from 'express';
import { obtenerHorariosDisponibles } from '../controllers/disponibilidad.controllers.js';
import { authMiddleware } from '../middlewares/authenticate.middleware.js';
import { authorizationMiddleware } from '../middlewares/authorization.middleware.js';
import { ROLES } from '../config/constant-roles.js';

const router = Router();

router.get(
    '/',
    authMiddleware,
    authorizationMiddleware([ROLES.CLIENTE]),
    obtenerHorariosDisponibles
);

export default router;
