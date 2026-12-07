import { Router } from 'express';
import {
    actualizarConfiguracionDisponibilidad,
    obtenerConfiguracionDisponibilidad,
    obtenerHorariosDisponibles
} from '../controllers/disponibilidad.controllers.js';
import { authMiddleware } from '../middlewares/authenticate.middleware.js';
import { authorizationMiddleware } from '../middlewares/authorization.middleware.js';
import { ROLES } from '../config/constant-roles.js';

const router = Router();

router.get(
    '/configuracion',
    authMiddleware,
    authorizationMiddleware([ROLES.VETERINARIO]),
    obtenerConfiguracionDisponibilidad
);
router.put(
    '/configuracion',
    authMiddleware,
    authorizationMiddleware([ROLES.VETERINARIO]),
    actualizarConfiguracionDisponibilidad
);
router.get(
    '/',
    authMiddleware,
    authorizationMiddleware([ROLES.CLIENTE, ROLES.RECEPCIONISTA]),
    obtenerHorariosDisponibles
);

export default router;
