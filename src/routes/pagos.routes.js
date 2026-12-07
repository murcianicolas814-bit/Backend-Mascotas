import { Router } from 'express';
import { crearPago, marcarPagoPagado, obtenerPagoPorId, obtenerPagos } from '../controllers/pagos.controllers.js';
import { authMiddleware } from '../middlewares/authenticate.middleware.js';
import { authorizationMiddleware } from '../middlewares/authorization.middleware.js';
import { ROLES } from '../config/constant-roles.js';

const router = Router();
router.use(authMiddleware, authorizationMiddleware([ROLES.ADMIN, ROLES.RECEPCIONISTA]));
router.get('/', obtenerPagos);
router.post('/', crearPago);
router.patch('/:id/estado', marcarPagoPagado);
router.get('/:id', obtenerPagoPorId);

export default router;
