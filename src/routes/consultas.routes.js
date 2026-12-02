import { Router } from 'express';
import {
    crearConsulta,
    obtenerConsultaPorId,
    obtenerConsultas
} from '../controllers/consultas.controllers.js';
import { authMiddleware } from '../middlewares/authenticate.middleware.js';
import { authorizationMiddleware } from '../middlewares/authorization.middleware.js';
import { ROLES } from '../config/constant-roles.js';

const router = Router();

router.use(authMiddleware);

router.post(
    '/',
    authorizationMiddleware([ROLES.VETERINARIO]),
    crearConsulta
);
router.get(
    '/',
    authorizationMiddleware([ROLES.ADMIN, ROLES.VETERINARIO, ROLES.CLIENTE]),
    obtenerConsultas
);
router.get(
    '/:id',
    authorizationMiddleware([ROLES.ADMIN, ROLES.VETERINARIO, ROLES.CLIENTE]),
    obtenerConsultaPorId
);
export default router;
