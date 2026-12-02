import { Router } from 'express';
import { actualizarPqrs, crearPqrs, obtenerPqrs } from '../controllers/pqrs.controllers.js';
import { authMiddleware } from '../middlewares/authenticate.middleware.js';
import { authorizationMiddleware } from '../middlewares/authorization.middleware.js';
import { ROLES } from '../config/constant-roles.js';

const router = Router();

router.use(authMiddleware);

router.post('/', authorizationMiddleware([ROLES.CLIENTE]), crearPqrs);
router.get(
    '/',
    authorizationMiddleware([ROLES.ADMIN, ROLES.RECEPCIONISTA, ROLES.CLIENTE]),
    obtenerPqrs
);
router.patch(
    '/:id',
    authorizationMiddleware([ROLES.ADMIN, ROLES.RECEPCIONISTA]),
    actualizarPqrs
);

export default router;
