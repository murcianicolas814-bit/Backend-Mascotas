import mongoose from 'mongoose';
import {
    dbCambiarEstadoAtencionInterna,
    dbCrearAtencionInterna,
    dbObtenerAtencionesInternas
} from '../services/atencionesInternas.services.js';

const crearErrorValidacion = (message) => Object.assign(new Error(message), { status: 400 });
const validarCampos = (body, permitidos) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw crearErrorValidacion('El body debe ser un objeto JSON');
    }
    const desconocido = Object.keys(body).find((campo) => !permitidos.includes(campo));
    if (desconocido) throw crearErrorValidacion(`El campo '${desconocido}' no está permitido`);
};

const procesarError = (error, res) => {
    if (error.status) return res.status(error.status).json({ ok: false, message: error.message });
    if (error.name === 'CastError') {
        return res.status(400).json({ ok: false, message: 'El identificador no tiene un formato válido' });
    }
    console.error('Error en atenciones internas:', error);
    return res.status(500).json({ ok: false, message: 'No se pudo completar la operación' });
};

export const obtenerAtencionesInternas = async (req, res) => {
    try {
        const permitidos = ['pagina', 'limite', 'estado', 'mascota'];
        const desconocido = Object.keys(req.query).find((campo) => !permitidos.includes(campo));
        if (desconocido) throw crearErrorValidacion(`El filtro '${desconocido}' no está permitido`);
        for (const campo of ['pagina', 'limite']) {
            if (req.query[campo] !== undefined && !/^[1-9]\d*$/.test(req.query[campo])) {
                throw crearErrorValidacion(`${campo} debe ser un entero positivo`);
            }
        }
        if (req.query.limite && Number(req.query.limite) > 100) {
            throw crearErrorValidacion('limite no puede ser mayor que 100');
        }
        if (req.query.mascota && !mongoose.isValidObjectId(req.query.mascota)) {
            throw crearErrorValidacion('mascota no tiene un formato válido');
        }
        if (req.query.estado && !['PENDIENTE', 'EN_ATENCION', 'ATENDIDA', 'CANCELADA'].includes(req.query.estado)) {
            throw crearErrorValidacion('estado no es válido');
        }
        const data = await dbObtenerAtencionesInternas(
            req.userFound,
            { pagina: req.query.pagina, limite: req.query.limite },
            { estado: req.query.estado, mascota: req.query.mascota }
        );
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        return procesarError(error, res);
    }
};

export const crearAtencionInterna = async (req, res) => {
    try {
        validarCampos(req.body, ['mascota', 'veterinario', 'motivo', 'diagnostico', 'notas', 'costo']);
        if (typeof req.body.mascota !== 'string' || !mongoose.isValidObjectId(req.body.mascota)) {
            throw crearErrorValidacion('mascota es obligatoria y debe tener un formato válido');
        }
        if (req.userFound.rol === 'RECEPCIONISTA' &&
            (typeof req.body.veterinario !== 'string' || !mongoose.isValidObjectId(req.body.veterinario))) {
            throw crearErrorValidacion('veterinario es obligatorio para recepción');
        }
        if (typeof req.body.motivo !== 'string' || !req.body.motivo.trim() || req.body.motivo.trim().length > 500) {
            throw crearErrorValidacion('motivo es obligatorio y no puede exceder 500 caracteres');
        }
        for (const campo of ['diagnostico', 'notas']) {
            if (req.body[campo] !== undefined &&
                (typeof req.body[campo] !== 'string' || req.body[campo].length > 5000)) {
                throw crearErrorValidacion(`${campo} debe ser texto de hasta 5000 caracteres`);
            }
        }
        const costo = Number(req.body.costo);
        if (!Number.isFinite(costo) || costo < 0) {
            throw crearErrorValidacion('costo debe ser un número mayor o igual a cero');
        }
        const data = await dbCrearAtencionInterna({ ...req.body, costo }, req.userFound);
        return res.status(201).json({ ok: true, message: 'Atención interna registrada', data });
    } catch (error) {
        return procesarError(error, res);
    }
};

export const cambiarEstadoAtencionInterna = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) throw crearErrorValidacion('id no tiene un formato válido');
        validarCampos(req.body, ['estado']);
        if (!['EN_ATENCION', 'ATENDIDA', 'CANCELADA'].includes(req.body.estado)) {
            throw crearErrorValidacion('estado no es válido');
        }
        const data = await dbCambiarEstadoAtencionInterna(req.params.id, req.body.estado, req.userFound);
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        return procesarError(error, res);
    }
};
