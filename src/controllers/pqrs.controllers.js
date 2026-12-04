import mongoose from 'mongoose';
import handleMongooseError from '../helpers/handle-mongoose-error.helper.js';
import {
    dbActualizarPqrs,
    dbCrearPqrs,
    dbObtenerHistoriaClinicaPqrs,
    dbObtenerPqrs,
    esSolicitudHistoriaClinica
} from '../services/pqrs.services.js';
import { crearDocumentoHistoriaClinicaPdf } from '../services/historiaClinicaPdf.services.js';

const crearErrorValidacion = (message) => Object.assign(new Error(message), { status: 400 });

const validarCampos = (body, permitidos) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw crearErrorValidacion('El body debe ser un objeto JSON');
    }
    const desconocido = Object.keys(body).find((campo) => !permitidos.includes(campo));
    if (desconocido) throw crearErrorValidacion(`El campo '${desconocido}' no está permitido`);
};

const validarFiltros = (query) => {
    const desconocido = Object.keys(query).find((campo) => !['estado', 'pagina', 'limite'].includes(campo));
    if (desconocido) throw crearErrorValidacion(`El filtro '${desconocido}' no está permitido`);
    for (const campo of ['pagina', 'limite']) {
        if (query[campo] !== undefined && !/^[1-9]\d*$/.test(query[campo])) {
            throw crearErrorValidacion(`${campo} debe ser un entero positivo`);
        }
    }
    if (query.limite && Number(query.limite) > 100) {
        throw crearErrorValidacion('limite no puede ser mayor que 100');
    }
    if (query.estado && !['Pendiente', 'En proceso', 'Resuelto'].includes(query.estado)) {
        throw crearErrorValidacion('estado no es válido');
    }
};

const validarTexto = (valor, campo, minimo, maximo) => {
    if (typeof valor !== 'string' || valor.trim().length < minimo || valor.trim().length > maximo) {
        throw crearErrorValidacion(`${campo} debe tener entre ${minimo} y ${maximo} caracteres`);
    }
    return valor.trim();
};

const procesarError = (error, res) => {
    if (error.status) return res.status(error.status).json({ ok: false, msg: error.message });
    const errores = handleMongooseError(error);
    if (errores) {
        return res.status(400).json({ ok: false, msg: Object.values(errores).join('; ') });
    }
    if (error.name === 'CastError') {
        return res.status(400).json({ ok: false, msg: 'El identificador no tiene un formato válido' });
    }
    console.error('Error en el módulo PQRS:', error);
    return res.status(500).json({ ok: false, msg: 'No se pudo completar la operación PQRS' });
};

export const crearPqrs = async (req, res) => {
    try {
        validarCampos(req.body, ['tipo', 'asunto', 'descripcion', 'mascotaHistoriaClinica']);
        if (!['Petición', 'Queja', 'Reclamo', 'Sugerencia'].includes(req.body.tipo)) {
            throw crearErrorValidacion('tipo debe ser Petición, Queja, Reclamo o Sugerencia');
        }
        const asunto = validarTexto(req.body.asunto, 'asunto', 2, 160);
        const descripcion = validarTexto(req.body.descripcion, 'descripcion', 2, 5000);
        const solicitaHistoriaClinica = esSolicitudHistoriaClinica({ asunto, descripcion });
        if (
            solicitaHistoriaClinica &&
            (!req.body.mascotaHistoriaClinica ||
                !mongoose.isValidObjectId(req.body.mascotaHistoriaClinica))
        ) {
            throw crearErrorValidacion('Selecciona una mascota para solicitar su historia clínica');
        }
        if (!solicitaHistoriaClinica && req.body.mascotaHistoriaClinica !== undefined) {
            throw crearErrorValidacion('Solo puedes seleccionar una mascota al solicitar su historia clínica');
        }
        const datos = {
            tipo: req.body.tipo,
            asunto,
            descripcion,
            solicitaHistoriaClinica,
            mascotaHistoriaClinica: solicitaHistoriaClinica ? req.body.mascotaHistoriaClinica : null
        };
        const data = await dbCrearPqrs(datos, req.userFound);
        return res.status(201).json({ ok: true, msg: 'Solicitud PQRS registrada con éxito', data });
    } catch (error) {
        return procesarError(error, res);
    }
};

export const obtenerPqrs = async (req, res) => {
    try {
        validarFiltros(req.query);
        const data = await dbObtenerPqrs(
            req.userFound,
            { pagina: req.query.pagina, limite: req.query.limite },
            { estado: req.query.estado }
        );
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        return procesarError(error, res);
    }
};

export const actualizarPqrs = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            throw crearErrorValidacion('id no tiene un formato válido');
        }
        validarCampos(req.body, ['estado', 'respuesta', 'mascotaHistoriaClinica']);
        if (!['Pendiente', 'En proceso', 'Resuelto'].includes(req.body.estado)) {
            throw crearErrorValidacion('estado no es válido');
        }
        if (
            req.body.mascotaHistoriaClinica !== undefined &&
            !mongoose.isValidObjectId(req.body.mascotaHistoriaClinica)
        ) {
            throw crearErrorValidacion('mascotaHistoriaClinica no tiene un formato válido');
        }
        const respuesta = typeof req.body.respuesta === 'string' ? req.body.respuesta.trim() : '';
        if (req.body.respuesta !== undefined && typeof req.body.respuesta !== 'string') {
            throw crearErrorValidacion('respuesta debe ser texto');
        }
        if (respuesta.length > 5000) {
            throw crearErrorValidacion('respuesta no puede exceder 5000 caracteres');
        }
        if (req.body.estado === 'Resuelto' && !respuesta) {
            throw crearErrorValidacion('Debe incluir una respuesta para resolver la solicitud');
        }

        const data = await dbActualizarPqrs(
            req.params.id,
            {
                estado: req.body.estado,
                respuesta,
                ...(req.body.mascotaHistoriaClinica
                    ? { mascotaHistoriaClinica: req.body.mascotaHistoriaClinica }
                    : {})
            },
            req.userFound
        );
        return res.status(200).json({ ok: true, msg: 'Solicitud PQRS actualizada con éxito', data });
    } catch (error) {
        return procesarError(error, res);
    }
};

export const descargarHistoriaClinicaPqrs = async (req, res) => {
    try {
        const historia = await dbObtenerHistoriaClinicaPqrs(req.params.id, req.userFound);
        const pdf = crearDocumentoHistoriaClinicaPdf(historia);
        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="historia-clinica-${historia.mascota._id}.pdf"`,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff'
        });
        pdf.on('error', (error) => {
            console.error('Error al generar el PDF de historia clínica:', error);
            if (!res.headersSent) {
                res.status(500).json({
                    ok: false,
                    msg: 'No se pudo generar la historia clínica'
                });
            } else {
                res.destroy(error);
            }
        });
        pdf.pipe(res);
        pdf.end();
    } catch (error) {
        return procesarError(error, res);
    }
};
