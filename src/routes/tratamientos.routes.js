import { Router } from 'express';
import {
    actualizarEstadoTratamiento,
    obtenerTratamientos
} from '../controllers/consultas.controllers.js';
import { authMiddleware } from '../middlewares/authenticate.middleware.js';
import { authorizationMiddleware } from '../middlewares/authorization.middleware.js';
import { ROLES } from '../config/constant-roles.js';

const router = Router();

router.use(authMiddleware);

router.get(
    '/',
    authorizationMiddleware([ROLES.ADMIN, ROLES.VETERINARIO, ROLES.CLIENTE]),
    obtenerTratamientos
);
router.patch(
    '/:id',
    authorizationMiddleware([ROLES.VETERINARIO]),
    actualizarEstadoTratamiento
);

export default router;
