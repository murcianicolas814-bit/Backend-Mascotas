import mongoose from 'mongoose';
import handleMongooseError from '../helpers/handle-mongoose-error.helper.js';
import {
    dbActualizarEstadoTratamiento,
    dbCrearConsulta,
    dbObtenerConsultaPorId,
    dbObtenerConsultas,
    dbObtenerTratamientos
} from '../services/consultas.services.js';

const crearErrorValidacion = (message) => Object.assign(new Error(message), { status: 400 });

const validarCampos = (body, permitidos) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw crearErrorValidacion('El body debe ser un objeto JSON');
    }
    const desconocido = Object.keys(body).find((campo) => !permitidos.includes(campo));
    if (desconocido) throw crearErrorValidacion(`El campo '${desconocido}' no está permitido`);
};

const validarFiltros = (query, permitidos) => {
    const desconocido = Object.keys(query).find((campo) => !permitidos.includes(campo));
    if (desconocido) throw crearErrorValidacion(`El filtro '${desconocido}' no está permitido`);
    for (const campo of ['mascota', 'cita']) {
        if (query[campo] && !mongoose.isValidObjectId(query[campo])) {
            throw crearErrorValidacion(`${campo} no tiene un formato válido`);
        }
    }
    for (const campo of ['pagina', 'limite']) {
        if (query[campo] !== undefined && !/^[1-9]\d*$/.test(query[campo])) {
            throw crearErrorValidacion(`${campo} debe ser un entero positivo`);
        }
    }
    if (query.limite && Number(query.limite) > 100) {
        throw crearErrorValidacion('limite no puede ser mayor que 100');
    }
};

const validarTexto = (valor, campo, obligatorio = false) => {
    if (obligatorio && (typeof valor !== 'string' || !valor.trim())) {
        throw crearErrorValidacion(`${campo} es obligatorio`);
    }
    if (valor !== undefined && typeof valor !== 'string') {
        throw crearErrorValidacion(`${campo} debe ser texto`);
    }
    return typeof valor === 'string' ? valor.trim() : undefined;
};

const validarNumero = (valor, campo, { obligatorio = false, minimo = 0 } = {}) => {
    if (valor === undefined || valor === null || valor === '') {
        if (obligatorio) throw crearErrorValidacion(`${campo} es obligatorio`);
        return undefined;
    }
    const numero = Number(valor);
    if (!Number.isFinite(numero) || numero < minimo) {
        throw crearErrorValidacion(`${campo} debe ser un número mayor o igual a ${minimo}`);
    }
    return numero;
};

const procesarError = (error, res) => {
    if (error.status) {
        return res.status(error.status).json({ ok: false, msg: error.message });
    }
    if (error.code === 11000) {
        return res.status(409).json({ ok: false, msg: 'Ya existe una consulta para esta cita' });
    }
    const errores = handleMongooseError(error);
    if (errores) {
        return res.status(400).json({ ok: false, msg: Object.values(errores).join('; ') });
    }
    if (error.name === 'CastError') {
        return res.status(400).json({ ok: false, msg: 'El identificador no tiene un formato válido' });
    }
    console.error('Error en el módulo clínico:', error);
    return res.status(500).json({ ok: false, msg: 'No se pudo completar la operación clínica' });
};

export const crearConsulta = async (req, res) => {
    try {
        validarCampos(req.body, [
            'citaId', 'fecha', 'hora', 'mascotaId', 'motivo', 'peso',
            'temperatura', 'proximoControl', 'diagnostico', 'tratamiento',
            'observaciones', 'medicamentos', 'vet'
        ]);
        if (typeof req.body.citaId !== 'string' || !mongoose.isValidObjectId(req.body.citaId)) {
            throw crearErrorValidacion('citaId es obligatorio y debe tener un formato válido');
        }

        const peso = validarNumero(req.body.peso, 'peso', { obligatorio: true, minimo: 0.01 });
        const temperatura = validarNumero(req.body.temperatura, 'temperatura');
        const diagnostico = validarTexto(req.body.diagnostico, 'diagnostico', true);
        const tratamiento = validarTexto(req.body.tratamiento, 'tratamiento');
        const observaciones = validarTexto(req.body.observaciones, 'observaciones');
        let proximoControl;
        if (req.body.proximoControl) {
            const fechaValida = typeof req.body.proximoControl === 'string' &&
                /^\d{4}-\d{2}-\d{2}$/.test(req.body.proximoControl) &&
                !Number.isNaN(Date.parse(`${req.body.proximoControl}T00:00:00.000Z`)) &&
                new Date(`${req.body.proximoControl}T00:00:00.000Z`).toISOString().slice(0, 10) === req.body.proximoControl;
            if (!fechaValida) {
                throw crearErrorValidacion('proximoControl debe ser una fecha válida');
            }
            proximoControl = new Date(req.body.proximoControl);
        }

        const medicamentosEntrada = req.body.medicamentos ?? [];
        if (!Array.isArray(medicamentosEntrada) || medicamentosEntrada.length > 30) {
            throw crearErrorValidacion('medicamentos debe ser una lista de hasta 30 elementos');
        }
        if (medicamentosEntrada.some((medicamento) =>
            !medicamento || typeof medicamento !== 'object' || Array.isArray(medicamento)
        )) {
            throw crearErrorValidacion('Cada medicamento debe ser un objeto');
        }
        const medicamentos = [];
        for (const medicamento of medicamentosEntrada) {
            if (medicamento.nombre === undefined || medicamento.nombre === '') continue;
            if (typeof medicamento.nombre !== 'string') {
                throw crearErrorValidacion('medicamento.nombre debe ser texto');
            }
            if (!medicamento.nombre.trim()) continue;
            validarCampos(medicamento, [
                'nombre', 'dosis', 'frecuencia', 'duracionDias', 'via', 'indicaciones'
            ]);
            medicamentos.push({
                nombre: validarTexto(medicamento.nombre, 'medicamento.nombre', true),
                dosis: validarTexto(medicamento.dosis, 'medicamento.dosis'),
                frecuencia: validarTexto(medicamento.frecuencia, 'medicamento.frecuencia'),
                duracionDias: validarNumero(medicamento.duracionDias, 'medicamento.duracionDias', {
                    obligatorio: true,
                    minimo: 1
                }),
                via: validarTexto(medicamento.via, 'medicamento.via') || 'Oral',
                indicaciones: validarTexto(medicamento.indicaciones, 'medicamento.indicaciones')
            });
        }
        if (medicamentos.some((medicamento) => !Number.isInteger(medicamento.duracionDias))) {
            throw crearErrorValidacion('medicamento.duracionDias debe ser un número entero');
        }

        const data = await dbCrearConsulta({
            citaId: req.body.citaId,
            peso,
            temperatura,
            proximoControl,
            diagnostico,
            tratamiento,
            observaciones,
            medicamentos
        }, req.userFound);
        return res.status(201).json({ ok: true, msg: 'Consulta registrada con éxito', data });
    } catch (error) {
        return procesarError(error, res);
    }
};

export const obtenerConsultas = async (req, res) => {
    try {
        validarFiltros(req.query, ['mascota', 'cita', 'pagina', 'limite']);
        const data = await dbObtenerConsultas(
            req.userFound,
            { pagina: req.query.pagina, limite: req.query.limite },
            { mascota: req.query.mascota, cita: req.query.cita }
        );
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        return procesarError(error, res);
    }
};

export const obtenerConsultaPorId = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            throw crearErrorValidacion('id no tiene un formato válido');
        }
        const data = await dbObtenerConsultaPorId(req.params.id, req.userFound);
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        return procesarError(error, res);
    }
};

export const obtenerTratamientos = async (req, res) => {
    try {
        validarFiltros(req.query, ['mascota', 'cita', 'estado', 'pagina', 'limite']);
        const estados = ['En curso', 'Finalizado', 'Suspendido'];
        if (req.query.estado && !estados.includes(req.query.estado)) {
            throw crearErrorValidacion('estado no es válido');
        }
        const data = await dbObtenerTratamientos(
            req.userFound,
            { pagina: req.query.pagina, limite: req.query.limite },
            { mascota: req.query.mascota, cita: req.query.cita, estado: req.query.estado }
        );
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        return procesarError(error, res);
    }
};

export const actualizarEstadoTratamiento = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            throw crearErrorValidacion('id no tiene un formato válido');
        }
        validarCampos(req.body, ['estado']);
        if (!['Finalizado', 'Suspendido'].includes(req.body.estado)) {
            throw crearErrorValidacion('estado debe ser Finalizado o Suspendido');
        }
        const data = await dbActualizarEstadoTratamiento(
            req.params.id,
            req.body.estado,
            req.userFound
        );
        return res.status(200).json({ ok: true, msg: 'Tratamiento actualizado con éxito', data });
    } catch (error) {
        return procesarError(error, res);
    }
};
