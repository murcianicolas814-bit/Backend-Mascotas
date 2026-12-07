import mongoose from 'mongoose';
import handleMongooseError from '../helpers/handle-mongoose-error.helper.js';
import { dbCrearPago, dbMarcarPagoPagado, dbObtenerPagoPorId, dbObtenerPagos } from '../services/pagos.services.js';

const crearErrorValidacion = (message) => Object.assign(new Error(message), { status: 400 });
const referencias = ['cita', 'consulta', 'atencionInterna'];
const validarCampos = (body, permitidos) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw crearErrorValidacion('El body debe ser un objeto JSON');
    }
    const desconocido = Object.keys(body).find((campo) => !permitidos.includes(campo));
    if (desconocido) throw crearErrorValidacion(`El campo '${desconocido}' no está permitido`);
};
const procesarError = (error, res) => {
    if (error.status) return res.status(error.status).json({ ok: false, message: error.message });
    const errores = handleMongooseError(error);
    if (errores) return res.status(400).json({ ok: false, message: Object.values(errores).join('; ') });
    console.error('Error en pagos:', error);
    return res.status(500).json({ ok: false, message: 'No se pudo completar la operación de pago' });
};

export const obtenerPagos = async (req, res) => {
    try {
        const desconocido = Object.keys(req.query)
            .find((campo) => !['estado', 'pagina', 'limite'].includes(campo));
        if (desconocido) throw crearErrorValidacion(`El filtro '${desconocido}' no está permitido`);
        for (const campo of ['pagina', 'limite']) {
            if (req.query[campo] !== undefined && !/^[1-9]\d*$/.test(req.query[campo])) {
                throw crearErrorValidacion(`${campo} debe ser un entero positivo`);
            }
        }
        if (req.query.limite && Number(req.query.limite) > 100) {
            throw crearErrorValidacion('limite no puede ser mayor que 100');
        }
        if (req.query.estado && !['PENDIENTE', 'PAGADO'].includes(req.query.estado)) {
            throw crearErrorValidacion('estado no es válido');
        }
        const data = await dbObtenerPagos(
            { pagina: req.query.pagina, limite: req.query.limite },
            { estado: req.query.estado }
        );
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        return procesarError(error, res);
    }
};

export const crearPago = async (req, res) => {
    try {
        validarCampos(req.body, [
            ...referencias, 'monto', 'metodo', 'estado', 'fecha'
        ]);
        if (referencias.filter((campo) => req.body[campo]).length !== 1) {
            throw crearErrorValidacion('Selecciona exactamente una cita o consulta para asociar el pago');
        }
        for (const campo of referencias) {
            if (req.body[campo] && !mongoose.isValidObjectId(req.body[campo])) {
                throw crearErrorValidacion(`${campo} no tiene un formato válido`);
            }
        }
        const monto = Number(req.body.monto);
        if (!Number.isFinite(monto) || monto <= 0) {
            throw crearErrorValidacion('monto debe ser un número mayor que cero');
        }
        if (!['EFECTIVO', 'TARJETA', 'TRANSFERENCIA'].includes(req.body.metodo)) {
            throw crearErrorValidacion('metodo no es válido');
        }
        if (req.body.estado && !['PENDIENTE', 'PAGADO'].includes(req.body.estado)) {
            throw crearErrorValidacion('estado no es válido');
        }
        if (req.body.fecha && (
            typeof req.body.fecha !== 'string' ||
            Number.isNaN(new Date(req.body.fecha).getTime())
        )) {
            throw crearErrorValidacion('fecha debe ser una fecha válida');
        }
        const data = await dbCrearPago({ ...req.body, monto }, req.userFound._id);
        return res.status(201).json({ ok: true, message: 'Pago registrado', data });
    } catch (error) {
        return procesarError(error, res);
    }
};

export const obtenerPagoPorId = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) throw crearErrorValidacion('id no tiene un formato válido');
        const data = await dbObtenerPagoPorId(req.params.id);
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        return procesarError(error, res);
    }
};

export const marcarPagoPagado = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) throw crearErrorValidacion('id no tiene un formato válido');
        validarCampos(req.body, ['estado']);
        if (req.body.estado !== 'PAGADO') {
            throw crearErrorValidacion('El único cambio de estado permitido es PAGADO');
        }
        const data = await dbMarcarPagoPagado(req.params.id);
        return res.status(200).json({ ok: true, message: 'Pago actualizado', data });
    } catch (error) {
        return procesarError(error, res);
    }
};
