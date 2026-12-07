import mongoose from 'mongoose';
import Empleado from '../models/auth/empleado.model.js';
import { ROLES } from '../config/constant-roles.js';
import handleMongooseError from '../helpers/handle-mongoose-error.helper.js';
import disponibilidadService from '../services/disponibilidadService.js';

const crearErrorValidacion = (message) => Object.assign(new Error(message), { status: 400 });
const obtenerEmpleadoVeterinario = async (usuarioId) => {
    const empleado = await Empleado.findOne({
        usuario: usuarioId,
        roles: ROLES.VETERINARIO,
        activo: true
    });
    if (!empleado) throw Object.assign(new Error('No se encontró un perfil veterinario activo'), { status: 404 });
    return empleado;
};

const validarHora = (valor) => typeof valor === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);
const horaEnMinutos = (hora) => {
    const [horas, minutos] = hora.split(':').map(Number);
    return horas * 60 + minutos;
};

const validarConfiguracion = (body) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw crearErrorValidacion('El body debe ser un objeto JSON');
    }
    const permitidos = ['estadoVet', 'horario', 'almuerzo', 'duracion', 'aceptaUrgencias', 'bloqueos'];
    const desconocido = Object.keys(body).find((campo) => !permitidos.includes(campo));
    if (desconocido) throw crearErrorValidacion(`El campo '${desconocido}' no está permitido`);
    if (!['disponible', 'cirugia', 'descanso'].includes(body.estadoVet)) {
        throw crearErrorValidacion('estadoVet no es válido');
    }
    if (!body.horario || typeof body.horario !== 'object' || Array.isArray(body.horario)) {
        throw crearErrorValidacion('horario debe ser un objeto por día de la semana');
    }
    for (const [dia, horario] of Object.entries(body.horario)) {
        if (!/^[0-6]$/.test(dia) || !horario || typeof horario.activo !== 'boolean') {
            throw crearErrorValidacion('Cada horario debe tener un día entre 0 y 6 y un indicador activo');
        }
        if (horario.activo && (
            !validarHora(horario.inicio) ||
            !validarHora(horario.fin) ||
            horaEnMinutos(horario.inicio) >= horaEnMinutos(horario.fin)
        )) {
            throw crearErrorValidacion(`El horario del día ${dia} no es válido`);
        }
    }
    if (!Number.isInteger(Number(body.duracion)) || Number(body.duracion) < 5 || Number(body.duracion) > 240) {
        throw crearErrorValidacion('duracion debe ser un entero entre 5 y 240 minutos');
    }
    if (typeof body.aceptaUrgencias !== 'boolean') {
        throw crearErrorValidacion('aceptaUrgencias debe ser booleano');
    }
    if (body.almuerzo !== undefined && body.almuerzo !== null) {
        const { inicio, fin } = body.almuerzo;
        if (!validarHora(inicio) || !validarHora(fin) || horaEnMinutos(inicio) >= horaEnMinutos(fin)) {
            throw crearErrorValidacion('El horario de almuerzo no es válido');
        }
    }
    if (!Array.isArray(body.bloqueos)) throw crearErrorValidacion('bloqueos debe ser una lista');
    for (const bloqueo of body.bloqueos) {
        if (
            !bloqueo ||
            typeof bloqueo.fecha !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(bloqueo.fecha) ||
            !validarHora(bloqueo.inicio) ||
            !validarHora(bloqueo.fin) ||
            horaEnMinutos(bloqueo.inicio) >= horaEnMinutos(bloqueo.fin) ||
            (bloqueo.motivo !== undefined && typeof bloqueo.motivo !== 'string')
        ) {
            throw crearErrorValidacion('Uno de los bloqueos no tiene un formato válido');
        }
    }
    return {
        estadoVet: body.estadoVet,
        horario: body.horario,
        almuerzo: body.almuerzo || null,
        duracion: Number(body.duracion),
        aceptaUrgencias: body.aceptaUrgencias,
        bloqueos: body.bloqueos.map((bloqueo) => ({
            fecha: bloqueo.fecha,
            inicio: bloqueo.inicio,
            fin: bloqueo.fin,
            motivo: bloqueo.motivo?.trim() || ''
        }))
    };
};

export const obtenerConfiguracionDisponibilidad = async (req, res) => {
    try {
        const empleado = await obtenerEmpleadoVeterinario(req.userFound._id);
        const data = disponibilidadService.normalizarConfiguracion(empleado.disponibilidad);
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ ok: false, message: error.message });
        console.error('Error al consultar configuración de disponibilidad:', error);
        return res.status(500).json({ ok: false, message: 'No se pudo consultar la disponibilidad' });
    }
};

export const actualizarConfiguracionDisponibilidad = async (req, res) => {
    try {
        const configuracion = validarConfiguracion(req.body);
        const empleado = await obtenerEmpleadoVeterinario(req.userFound._id);
        empleado.disponibilidad = configuracion;
        await empleado.save();
        return res.status(200).json({ ok: true, data: configuracion });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ ok: false, message: error.message });
        const errores = handleMongooseError(error);
        if (errores) {
            return res.status(400).json({ ok: false, message: Object.values(errores).join('; ') });
        }
        console.error('Error al actualizar configuración de disponibilidad:', error);
        return res.status(500).json({ ok: false, message: 'No se pudo guardar la disponibilidad' });
    }
};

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
            usuarioId: req.userFound._id,
            rol: req.userFound.rol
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
