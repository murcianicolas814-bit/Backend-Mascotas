import { Router } from 'express';
import {
    cambiarEstadoAtencionInterna,
    crearAtencionInterna,
    obtenerAtencionesInternas
} from '../controllers/atencionesInternas.controllers.js';
import { authMiddleware } from '../middlewares/authenticate.middleware.js';
import { authorizationMiddleware } from '../middlewares/authorization.middleware.js';
import { ROLES } from '../config/constant-roles.js';

const router = Router();
const rolesAtencion = [ROLES.RECEPCIONISTA, ROLES.VETERINARIO];

router.use(authMiddleware, authorizationMiddleware(rolesAtencion));
router.get('/', obtenerAtencionesInternas);
router.post('/', crearAtencionInterna);
router.patch('/:id/estado', cambiarEstadoAtencionInterna);

export default router;
