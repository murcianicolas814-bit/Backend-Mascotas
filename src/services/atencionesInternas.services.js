import mongoose from 'mongoose';
import AtencionInterna from '../models/atencion-interna.model.js';
import Cita from '../models/cita.model.js';
import Empleado from '../models/auth/empleado.model.js';
import Mascota from '../models/mascota.model.js';
import { resolverPerfilVeterinario } from '../helpers/user-orchestrator.helper.js';
import { ROLES } from '../config/constant-roles.js';

const crearError = (message, status = 400) => Object.assign(new Error(message), { status });
const idDe = (valor) => valor?._id || valor;
const TRANSICIONES = Object.freeze({
    PENDIENTE: ['EN_ATENCION', 'CANCELADA'],
    EN_ATENCION: ['ATENDIDA', 'CANCELADA'],
    ATENDIDA: [],
    CANCELADA: []
});

const poblarAtencion = (query) => query
    .populate({
        path: 'mascota',
        populate: { path: 'cliente', populate: { path: 'usuario', select: 'nombres apellidos telefono' } }
    })
    .populate({
        path: 'cliente',
        populate: { path: 'usuario', select: 'nombres apellidos telefono' }
    })
    .populate({
        path: 'veterinario',
        populate: { path: 'usuario', select: 'nombres apellidos' }
    });

const obtenerVeterinario = async (id) => {
    if (!mongoose.isValidObjectId(id)) throw crearError('veterinario no tiene un formato válido');
    const empleado = await Empleado.findById(id).populate('usuario', 'activo');
    if (
        !empleado ||
        !empleado.activo ||
        !empleado.roles?.includes(ROLES.VETERINARIO) ||
        !empleado.usuario?.activo
    ) {
        throw crearError('No se encontró un veterinario activo', 404);
    }
    return empleado;
};

const obtenerAlcance = async (usuario) => {
    if (usuario.rol === ROLES.RECEPCIONISTA) return {};
    if (usuario.rol === ROLES.VETERINARIO) {
        const veterinario = await resolverPerfilVeterinario(usuario._id);
        if (!veterinario.activo || !veterinario.usuario?.activo) {
            throw crearError('El perfil de veterinario está inactivo', 403);
        }
        return { veterinario: veterinario._id };
    }
    throw crearError('No tienes permiso para consultar atenciones internas', 403);
};

export const dbCrearAtencionInterna = async (datos, usuario) => {
    if (![ROLES.RECEPCIONISTA, ROLES.VETERINARIO].includes(usuario.rol)) {
        throw crearError('Solo Recepción o un veterinario pueden registrar atenciones internas', 403);
    }
    if (!mongoose.isValidObjectId(datos.mascota)) throw crearError('mascota no tiene un formato válido');
    const mascota = await Mascota.findById(datos.mascota).populate('cliente');
    if (!mascota || !mascota.activa || !mascota.cliente?.activo) {
        throw crearError('No se encontró una mascota activa con un cliente activo', 404);
    }

    let veterinario;
    if (usuario.rol === ROLES.VETERINARIO) {
        veterinario = await resolverPerfilVeterinario(usuario._id);
        if (!veterinario.activo || !veterinario.usuario?.activo) {
            throw crearError('El perfil de veterinario está inactivo', 403);
        }
        const citaAsignada = await Cita.exists({
            empleado: veterinario._id,
            mascota: mascota._id
        });
        const atencionAsignada = await AtencionInterna.exists({
            veterinario: veterinario._id,
            mascota: mascota._id
        });
        if (!citaAsignada && !atencionAsignada) {
            throw crearError('Solo puedes registrar atenciones para tus pacientes asignados', 403);
        }
    } else {
        veterinario = await obtenerVeterinario(datos.veterinario);
    }

    const atencion = await AtencionInterna.create({
        mascota: mascota._id,
        cliente: mascota.cliente._id,
        veterinario: veterinario._id,
        motivo: datos.motivo.trim(),
        diagnostico: datos.diagnostico?.trim() || '',
        notas: datos.notas?.trim() || '',
        costo: datos.costo,
        estado: 'PENDIENTE',
        creadaPor: usuario._id
    });
    return poblarAtencion(AtencionInterna.findById(atencion._id));
};

export const dbObtenerAtencionesInternas = async (usuario, paginacion = {}, filtros = {}) => {
    const query = await obtenerAlcance(usuario);
    if (filtros.estado) query.estado = filtros.estado;
    if (filtros.mascota) query.mascota = filtros.mascota;

    const pagina = Math.max(1, Number.parseInt(paginacion.pagina, 10) || 1);
    const limite = Math.min(100, Math.max(1, Number.parseInt(paginacion.limite, 10) || 10));
    const [atenciones, total] = await Promise.all([
        poblarAtencion(AtencionInterna.find(query))
            .sort({ createdAt: -1 })
            .skip((pagina - 1) * limite)
            .limit(limite),
        AtencionInterna.countDocuments(query)
    ]);
    return { atenciones, total, pagina, limite, totalPaginas: Math.ceil(total / limite) };
};

export const dbCambiarEstadoAtencionInterna = async (id, nuevoEstado, usuario) => {
    if (!mongoose.isValidObjectId(id)) throw crearError('id no tiene un formato válido');
    const alcance = await obtenerAlcance(usuario);
    const atencion = await AtencionInterna.findOne({ _id: id, ...alcance });
    if (!atencion) throw crearError('No se encontró la atención interna', 404);
    if (!TRANSICIONES[atencion.estado]?.includes(nuevoEstado)) {
        throw crearError(`No se puede cambiar la atención de ${atencion.estado} a ${nuevoEstado}`, 409);
    }
    const actualizada = await AtencionInterna.findOneAndUpdate(
        { _id: atencion._id, estado: atencion.estado },
        { $set: { estado: nuevoEstado } },
        { new: true, runValidators: true }
    );
    if (!actualizada) throw crearError('La atención cambió de estado; actualiza la lista', 409);
    return poblarAtencion(AtencionInterna.findById(actualizada._id));
};
