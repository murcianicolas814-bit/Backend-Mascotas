import mongoose from 'mongoose';
import Cita from '../models/cita.model.js';
import Consulta from '../models/consulta.model.js';
import Tratamiento from '../models/tratamiento.model.js';
import { resolverPerfilCliente, resolverPerfilVeterinario } from '../helpers/user-orchestrator.helper.js';
import { ROLES } from '../config/constant-roles.js';

const crearError = (message, status = 400) => Object.assign(new Error(message), { status });
const idDe = (valor) => valor?._id || valor;

const obtenerAlcance = async (usuario) => {
    if (usuario.rol === ROLES.ADMIN) return {};

    if (usuario.rol === ROLES.CLIENTE) {
        const cliente = await resolverPerfilCliente(usuario._id);
        if (!cliente.activo) throw crearError('El perfil de cliente está inactivo', 403);
        return { cliente: cliente._id };
    }

    if (usuario.rol === ROLES.VETERINARIO) {
        const empleado = await resolverPerfilVeterinario(usuario._id);
        if (!empleado.activo || !empleado.usuario?.activo) {
            throw crearError('El perfil de veterinario está inactivo', 403);
        }
        return { veterinario: empleado._id };
    }

    throw crearError('No tienes permiso para consultar historias clínicas', 403);
};

const poblarConsulta = (query) => query
    .populate({
        path: 'cita',
        populate: ['servicio', 'sede']
    })
    .populate('mascota')
    .populate({
        path: 'cliente',
        populate: { path: 'usuario', select: 'nombres apellidos correo' }
    })
    .populate({
        path: 'veterinario',
        populate: { path: 'usuario', select: 'nombres apellidos' }
    });

const poblarTratamiento = (query) => query
    .populate('consulta')
    .populate('mascota')
    .populate({
        path: 'cliente',
        populate: { path: 'usuario', select: 'nombres apellidos' }
    })
    .populate({
        path: 'veterinario',
        populate: { path: 'usuario', select: 'nombres apellidos' }
    });

export const dbCrearConsulta = async (datos, usuarioAutenticado) => {
    if (usuarioAutenticado.rol !== ROLES.VETERINARIO) {
        throw crearError('Solo un veterinario puede registrar una consulta clínica', 403);
    }
    if (!mongoose.isValidObjectId(datos.citaId)) {
        throw crearError('citaId no tiene un formato válido');
    }

    const veterinario = await resolverPerfilVeterinario(usuarioAutenticado._id);
    if (!veterinario.activo || !veterinario.usuario?.activo) {
        throw crearError('El perfil de veterinario está inactivo', 403);
    }

    const cita = await Cita.findById(datos.citaId);
    if (!cita) throw crearError('No se encontró la cita', 404);
    if (String(idDe(cita.empleado)) !== String(veterinario._id)) {
        throw crearError('Solo puedes registrar consultas de tus citas asignadas', 403);
    }
    if (!['PROGRAMADA', 'CONFIRMADA'].includes(cita.estado)) {
        throw crearError(`No se puede registrar una consulta para una cita en estado ${cita.estado}`, 409);
    }

    const fechaCambio = new Date();
    const fechaActualizada = await Cita.findOneAndUpdate(
        { _id: cita._id, estado: { $in: ['PROGRAMADA', 'CONFIRMADA'] } },
        {
            $set: { estado: 'ATENDIDA' },
            $push: {
                historialCambios: {
                    fecha: fechaCambio,
                    usuario: usuarioAutenticado._id,
                    campo: 'estado',
                    valorAnterior: cita.estado,
                    valorNuevo: 'ATENDIDA',
                    motivo: 'Consulta clínica registrada'
                }
            }
        },
        { new: false }
    );
    if (!fechaActualizada) {
        throw crearError('La cita cambió de estado y ya no puede iniciarse como consulta', 409);
    }

    let consulta;
    try {
        consulta = await Consulta.create({
            cita: cita._id,
            mascota: cita.mascota,
            cliente: cita.cliente,
            veterinario: veterinario._id,
            fecha: cita.fechaInicio,
            peso: datos.peso,
            temperatura: datos.temperatura,
            proximoControl: datos.proximoControl,
            diagnostico: datos.diagnostico,
            tratamiento: datos.tratamiento,
            observaciones: datos.observaciones,
            medicamentos: datos.medicamentos
        });

        if (datos.medicamentos.length > 0) {
            await Tratamiento.insertMany(datos.medicamentos.map((medicamento) => ({
                consulta: consulta._id,
                cita: cita._id,
                mascota: cita.mascota,
                cliente: cita.cliente,
                veterinario: veterinario._id,
                ...medicamento
            })));
        }

        return await poblarConsulta(Consulta.findById(consulta._id));
    } catch (error) {
        if (consulta) {
            await Tratamiento.deleteMany({ consulta: consulta._id });
            await Consulta.findByIdAndDelete(consulta._id);
        }
        await Cita.updateOne(
            {
                _id: cita._id,
                estado: 'ATENDIDA',
                historialCambios: {
                    $elemMatch: {
                        fecha: fechaCambio,
                        usuario: usuarioAutenticado._id,
                        campo: 'estado',
                        valorNuevo: 'ATENDIDA'
                    }
                }
            },
            {
                $set: { estado: fechaActualizada.estado },
                $pull: { historialCambios: { fecha: fechaCambio } }
            }
        );
        if (error.code === 11000) {
            throw crearError('Esta cita ya tiene una consulta registrada', 409);
        }
        throw error;
    }
};

export const dbObtenerConsultas = async (usuario, paginacion = {}, filtros = {}) => {
    const alcance = await obtenerAlcance(usuario);
    const query = { ...alcance };
    if (filtros.mascota) query.mascota = filtros.mascota;
    if (filtros.cita) query.cita = filtros.cita;

    const pagina = Math.max(1, Number.parseInt(paginacion.pagina, 10) || 1);
    const limite = Math.min(100, Math.max(1, Number.parseInt(paginacion.limite, 10) || 10));
    const [consultas, total] = await Promise.all([
        poblarConsulta(Consulta.find(query))
            .sort({ fecha: -1, createdAt: -1 })
            .skip((pagina - 1) * limite)
            .limit(limite),
        Consulta.countDocuments(query)
    ]);

    return {
        consultas,
        total,
        pagina,
        limite,
        totalPaginas: Math.ceil(total / limite)
    };
};

export const dbObtenerConsultaPorId = async (id, usuario) => {
    const alcance = await obtenerAlcance(usuario);
    const consulta = await poblarConsulta(Consulta.findOne({ _id: id, ...alcance }));
    if (!consulta) throw crearError('No se encontró la consulta', 404);
    return consulta;
};

export const dbObtenerTratamientos = async (usuario, paginacion = {}, filtros = {}) => {
    const alcance = await obtenerAlcance(usuario);
    const query = { ...alcance };
    if (filtros.mascota) query.mascota = filtros.mascota;
    if (filtros.cita) query.cita = filtros.cita;
    if (filtros.estado) query.estado = filtros.estado;

    const pagina = Math.max(1, Number.parseInt(paginacion.pagina, 10) || 1);
    const limite = Math.min(100, Math.max(1, Number.parseInt(paginacion.limite, 10) || 10));
    const [tratamientos, total] = await Promise.all([
        poblarTratamiento(Tratamiento.find(query))
            .sort({ inicio: -1, createdAt: -1 })
            .skip((pagina - 1) * limite)
            .limit(limite),
        Tratamiento.countDocuments(query)
    ]);

    return {
        tratamientos,
        total,
        pagina,
        limite,
        totalPaginas: Math.ceil(total / limite)
    };
};

export const dbActualizarEstadoTratamiento = async (id, estado, usuarioAutenticado) => {
    if (usuarioAutenticado.rol !== ROLES.VETERINARIO) {
        throw crearError('Solo un veterinario puede actualizar el estado de un tratamiento', 403);
    }

    const veterinario = await resolverPerfilVeterinario(usuarioAutenticado._id);
    if (!veterinario.activo || !veterinario.usuario?.activo) {
        throw crearError('El perfil de veterinario está inactivo', 403);
    }

    const tratamiento = await Tratamiento.findOneAndUpdate(
        { _id: id, veterinario: veterinario._id, estado: 'En curso' },
        { $set: { estado } },
        { new: true, runValidators: true }
    );
    if (!tratamiento) {
        const existe = await Tratamiento.exists({ _id: id });
        if (!existe) throw crearError('No se encontró el tratamiento', 404);
        throw crearError('No puedes actualizar este tratamiento o ya no está en curso', 403);
    }

    return poblarTratamiento(Tratamiento.findById(tratamiento._id));
};
