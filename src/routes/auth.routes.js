import { Router } from 'express';
import { createUser } from '../controllers/usuarios.controllers.js';
import {
    loginUser,
    requestPasswordReset,
    resetPassword,
    verifyAuthenticate
} from '../controllers/auth.controllers.js';

import { authMiddleware } from '../middlewares/authenticate.middleware.js';
import { authorizationMiddleware } from '../middlewares/authorization.middleware.js';
import withoutRoleMiddleware from '../middlewares/without-role.middleware.js';

// Crea una instancia de las rutas de Express
const router = Router();

// Define las rutas para la autenticacion

// 1. Registro publico de usuarios (default: CUSTOMER) Middleware asegurarme que solo se registre CUSTOMER
router.post('/register', withoutRoleMiddleware, createUser);

// 2. Login de usuarios
router.post('/login', loginUser);

// 3. Renovación de Credenciales (Token)
router.get('/renew-token', authMiddleware, verifyAuthenticate);

router.post('/forgot-password', requestPasswordReset);
router.post('/reset-password', resetPassword);

// 5. Habilitar cuenta registrada publicamente


// Exportar las rutas definidas en este archivo
export default router;