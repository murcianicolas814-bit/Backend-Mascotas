import mongoose from 'mongoose';
import handleMongooseError from '../helpers/handle-mongoose-error.helper.js';
import disponibilidadService from '../services/disponibilidadService.js';

const crearErrorValidacion = (message) => Object.assign(new Error(message), { status: 400 });

export const obtenerHorariosDisponibles = async (req, res) => {
    try {
        const camposPermitidos = ['fecha', 'empleado', 'sede', 'servicio'];
        const desconocido = Object.keys(req.query)
            .find((campo) => !camposPermitidos.includes(campo));
        if (desconocido) {
            throw crearErrorValidacion(`El filtro '${desconocido}' no está permitido`);
        }

        for (const campo of camposPermitidos) {
            if (typeof req.query[campo] !== 'string' || !req.query[campo].trim()) {
                throw crearErrorValidacion(`${campo} es obligatorio`);
            }
        }

        if (!/^\d{4}-\d{2}-\d{2}$/.test(req.query.fecha)) {
            throw crearErrorValidacion('fecha debe tener el formato YYYY-MM-DD');
        }
        for (const campo of ['empleado', 'sede', 'servicio']) {
            if (!mongoose.isValidObjectId(req.query[campo])) {
                throw crearErrorValidacion(`${campo} no tiene un formato válido`);
            }
        }

        const data = await disponibilidadService.obtenerHorariosDisponibles({
            fecha: req.query.fecha,
            empleadoId: req.query.empleado,
            sedeId: req.query.sede,
            servicioId: req.query.servicio,
            usuarioId: req.userFound._id
        });
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                ok: false,
                code: 'REQUEST_ERROR',
                message: error.message
            });
        }
        if (error.name === 'CastError') {
            return res.status(400).json({
                ok: false,
                code: 'INVALID_ID',
                message: 'El identificador no tiene un formato válido'
            });
        }
        const erroresMongoose = handleMongooseError(error);
        if (erroresMongoose) {
            return res.status(400).json({
                ok: false,
                code: 'VALIDATION_ERROR',
                message: Object.values(erroresMongoose).join('; ')
            });
        }

        console.error('Error al consultar disponibilidad de citas:', error);
        return res.status(500).json({
            ok: false,
            code: 'INTERNAL_ERROR',
            message: 'No se pudo consultar la disponibilidad de citas'
        });
    }
};
