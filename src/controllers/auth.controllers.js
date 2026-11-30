import { createHash, randomBytes } from "node:crypto";
import Usuario from "../models/auth/usuario.model.js";
import { generatePassword, verifyPassword } from "../helpers/bcrypt.helpers.js";
import { generateToken } from "../helpers/jwt.helpers.js";
import { dbGetUserByEmail } from "../services/usuarios.services.js";
import {
    sendPasswordResetEmail,
    verifySmtpConnection
} from "../services/email.services.js";

const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;
const PASSWORD_RESET_COOLDOWN_MS = 60 * 1000;
const PASSWORD_RESET_MESSAGE = 'Si existe una cuenta activa con ese correo, recibirás un enlace para restablecer la contraseña.';

const hashResetToken = (token) =>
    createHash('sha256').update(token).digest('hex');

const loginUser = async ( req, res ) => {
    try {
        const inputData = req.body;
        const correo = inputData.correo || inputData.email;
        const password = inputData.password || inputData.contraseña;

        if ( ! correo ) {
            return res.status(400).json({
                msg: 'El correo electrónico es obligatorio (campo correo o email)'
            });
        }

        if ( ! password ) {
            return res.status(400).json({
                msg: 'La contraseña es obligatoria (campo password)'
            });
        }

        // Buscar usuario incluyendo passwordHash para validar
        const userFound = await dbGetUserByEmail( correo, true );

        if ( ! userFound ) {
            return res.status(404).json({
                msg: 'El usuario no existe o se encuentra inactivo. Por favor verifique sus credenciales'
            });
        }

        // Verificar si la contraseña es válida
        const hashToVerify = userFound.passwordHash || userFound.password;
        const isValid = verifyPassword( password, hashToVerify );

        if ( ! isValid ) {
            return res.status(401).json({
                msg: 'Contraseña o credenciales inválidas'
            });
        }

        // Generar Payload para el Token JWT
        const payload = {
            _id: userFound._id,
            nombres: userFound.nombres,
            apellidos: userFound.apellidos,
            correo: userFound.correo,
            rol: userFound.rol,
            activo: userFound.activo,
            empleado: userFound.empleado,
            cliente: userFound.cliente,
            // Campos de compatibilidad hacia atrás:
            name: `${userFound.nombres} ${userFound.apellidos}`.trim(),
            email: userFound.correo,
            role: userFound.rol,
            status: userFound.activo
        };

        const token = generateToken( payload );

        // Convertir a objeto y limpiar datos sensibles
        const jsonObj = userFound.toObject();
        delete jsonObj.passwordHash;
        delete jsonObj.password;

        res.json({
            msg: 'Login de usuario exitoso',
            token: token,
            data: jsonObj
        });
    } 
    catch (error) {
        console.error( error );
        res.status(500).json({
            msg: 'No se pudo autenticar el usuario'
        });
    }
}

const verifyAuthenticate = ( req, res ) => {
    try {
        const userFound = req.userFound;

        const newPayload = {
            _id: userFound._id,
            nombres: userFound.nombres,
            apellidos: userFound.apellidos,
            correo: userFound.correo,
            rol: userFound.rol,
            activo: userFound.activo,
            empleado: userFound.empleado,
            cliente: userFound.cliente,
            name: `${userFound.nombres} ${userFound.apellidos}`.trim(),
            email: userFound.correo,
            role: userFound.rol,
            status: userFound.activo
        };

        const newToken = generateToken( newPayload );

        const jsObj = userFound.toObject();
        delete jsObj.passwordHash;
        delete jsObj.password;

        res.json({
            msg: 'Autenticidad del Token Verificada con éxito',
            token: newToken,
            data: jsObj
        });
    } catch (error) {
        console.error( error );
        res.status(500).json({
            msg: 'No se pudo verificar la autenticidad de las credenciales'
        });
    }
}

const requestPasswordReset = async (req, res) => {
    const correo = typeof req.body?.correo === 'string'
        ? req.body.correo.trim().toLowerCase()
        : '';
    if (!correo) {
        return res.status(400).json({ msg: 'El correo electrónico es obligatorio' });
    }

    try {
        try {
            await verifySmtpConnection();
        } catch (error) {
            console.error('El servicio SMTP no está disponible:', error.message);
            return res.status(503).json({
                msg: 'El servicio de correo no está configurado o disponible. Verifica los datos SMTP del servidor.'
            });
        }

        const userFound = await Usuario.findOne({ correo, activo: true })
            .select('+passwordResetSentAt');
        if (!userFound) {
            return res.status(200).json({ msg: PASSWORD_RESET_MESSAGE });
        }

        const ahora = Date.now();
        if (
            userFound.passwordResetSentAt &&
            ahora - userFound.passwordResetSentAt.getTime() < PASSWORD_RESET_COOLDOWN_MS
        ) {
            return res.status(200).json({ msg: PASSWORD_RESET_MESSAGE });
        }

        const token = randomBytes(32).toString('hex');
        const tokenHash = hashResetToken(token);
        const expiresAt = new Date(ahora + PASSWORD_RESET_TTL_MS);
        const updated = await Usuario.updateOne(
            { _id: userFound._id },
            {
                $set: {
                    passwordResetTokenHash: tokenHash,
                    passwordResetExpiresAt: expiresAt,
                    passwordResetSentAt: new Date(ahora)
                }
            }
        );

        if (updated.matchedCount !== 1) {
            throw new Error('No se pudo preparar el restablecimiento de contraseña.');
        }

        const frontendUrl = new URL(
            process.env.FRONTEND_URL || 'http://localhost:5173'
        );
        const resetUrl = new URL('/restablecer-contrasena', frontendUrl);
        resetUrl.searchParams.set('token', token);

        try {
            await sendPasswordResetEmail({
                to: userFound.correo,
                nombre: userFound.nombres,
                resetUrl: resetUrl.toString()
            });
        } catch (error) {
            await Usuario.updateOne(
                { _id: userFound._id, passwordResetTokenHash: tokenHash },
                {
                    $unset: {
                        passwordResetTokenHash: 1,
                        passwordResetExpiresAt: 1,
                        passwordResetSentAt: 1
                    }
                }
            );
            console.error('No se pudo enviar el correo de recuperación:', error.message);
            return res.status(503).json({
                msg: 'No se pudo enviar el correo de recuperación. Verifica la configuración SMTP del servidor.'
            });
        }

        return res.status(200).json({ msg: PASSWORD_RESET_MESSAGE });
    } catch (error) {
        console.error('Error al solicitar restablecimiento de contraseña:', error);
        return res.status(500).json({
            msg: 'No se pudo procesar la solicitud de recuperación.'
        });
    }
};

const resetPassword = async (req, res) => {
    const { token, password } = req.body || {};
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
        return res.status(400).json({ msg: 'El enlace de recuperación no es válido o expiró.' });
    }
    if (typeof password !== 'string' || password.length < 8) {
        return res.status(400).json({
            msg: 'La contraseña debe tener al menos 8 caracteres.'
        });
    }

    try {
        const tokenHash = hashResetToken(token);
        const ahora = new Date();
        const userFound = await Usuario.findOne({
            passwordResetTokenHash: tokenHash,
            passwordResetExpiresAt: { $gt: ahora }
        }).select('+passwordResetTokenHash +passwordResetExpiresAt');

        if (!userFound) {
            return res.status(400).json({ msg: 'El enlace de recuperación no es válido o expiró.' });
        }

        const updated = await Usuario.updateOne(
            {
                _id: userFound._id,
                passwordResetTokenHash: tokenHash,
                passwordResetExpiresAt: { $gt: ahora }
            },
            {
                $set: { passwordHash: generatePassword(password) },
                $unset: {
                    passwordResetTokenHash: 1,
                    passwordResetExpiresAt: 1,
                    passwordResetSentAt: 1
                }
            },
            { runValidators: true }
        );

        if (updated.modifiedCount !== 1) {
            return res.status(400).json({ msg: 'El enlace de recuperación no es válido o expiró.' });
        }

        return res.status(200).json({
            msg: 'La contraseña fue restablecida. Ya puedes iniciar sesión.'
        });
    } catch (error) {
        console.error('Error al restablecer la contraseña:', error);
        return res.status(500).json({
            msg: 'No se pudo restablecer la contraseña.'
        });
    }
};

export {
    loginUser,
    requestPasswordReset,
    resetPassword,
    verifyAuthenticate
}
