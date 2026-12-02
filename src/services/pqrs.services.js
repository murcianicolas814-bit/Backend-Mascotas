import mongoose from 'mongoose';
import Pqrs from '../models/pqrs.model.js';
import { resolverPerfilCliente } from '../helpers/user-orchestrator.helper.js';
import { ROLES } from '../config/constant-roles.js';

const crearError = (message, status = 400) => Object.assign(new Error(message), { status });
const ROLES_ATENCION = [ROLES.ADMIN, ROLES.RECEPCIONISTA];

const poblarCliente = (query) => query.populate({
    path: 'cliente',
    select: 'usuario',
    populate: { path: 'usuario', select: 'nombres apellidos' }
});

const serializarPqrs = (pqrs) => {
    const documento = pqrs.toObject();
    const persona = documento.cliente?.usuario;
    const nombreCliente = [persona?.nombres, persona?.apellidos]
        .filter(Boolean)
        .join(' ')
        .trim();

    return {
        _id: String(documento._id),
        id: String(documento._id),
        clienteId: String(documento.cliente?._id || documento.cliente),
        nombreCliente: nombreCliente || 'Cliente',
        tipo: documento.tipo,
        asunto: documento.asunto,
        descripcion: documento.descripcion,
        fecha: documento.fecha,
        estado: documento.estado,
        respuesta: documento.respuesta,
        atendidaPor: documento.atendidaPor ? String(documento.atendidaPor) : null,
        respondidaEn: documento.respondidaEn,
        createdAt: documento.createdAt,
        updatedAt: documento.updatedAt
    };
};

const obtenerQueryAcceso = async (usuario) => {
    if (ROLES_ATENCION.includes(usuario.rol)) return {};
    if (usuario.rol !== ROLES.CLIENTE) {
        throw crearError('No tienes permiso para consultar solicitudes PQRS', 403);
    }

    const cliente = await resolverPerfilCliente(usuario._id);
    if (!cliente.activo || !usuario.activo) {
        throw crearError('El perfil de cliente está inactivo', 403);
    }
    return { cliente: cliente._id };
};

export const dbCrearPqrs = async (datos, usuarioAutenticado) => {
    if (usuarioAutenticado.rol !== ROLES.CLIENTE) {
        throw crearError('Solo un cliente puede registrar una solicitud PQRS', 403);
    }

    const cliente = await resolverPerfilCliente(usuarioAutenticado._id);
    if (!cliente.activo || !usuarioAutenticado.activo) {
        throw crearError('El perfil de cliente está inactivo', 403);
    }

    const pqrs = await Pqrs.create({
        cliente: cliente._id,
        usuario: usuarioAutenticado._id,
        tipo: datos.tipo,
        asunto: datos.asunto,
        descripcion: datos.descripcion
    });
    const creada = await poblarCliente(Pqrs.findById(pqrs._id));
    return serializarPqrs(creada);
};

export const dbObtenerPqrs = async (usuario, paginacion = {}, filtros = {}) => {
    const query = await obtenerQueryAcceso(usuario);
    if (filtros.estado) query.estado = filtros.estado;

    const pagina = Math.max(1, Number.parseInt(paginacion.pagina, 10) || 1);
    const limite = Math.min(100, Math.max(1, Number.parseInt(paginacion.limite, 10) || 10));
    const [solicitudes, total] = await Promise.all([
        poblarCliente(Pqrs.find(query))
            .sort({ fecha: -1, createdAt: -1 })
            .skip((pagina - 1) * limite)
            .limit(limite),
        Pqrs.countDocuments(query)
    ]);

    return {
        solicitudes: solicitudes.map(serializarPqrs),
        total,
        pagina,
        limite,
        totalPaginas: Math.ceil(total / limite)
    };
};

export const dbActualizarPqrs = async (id, datos, usuarioAutenticado) => {
    if (!ROLES_ATENCION.includes(usuarioAutenticado.rol)) {
        throw crearError('Solo Administración o Recepción puede gestionar solicitudes PQRS', 403);
    }
    if (!mongoose.isValidObjectId(id)) throw crearError('id no tiene un formato válido');

    const pqrs = await Pqrs.findById(id);
    if (!pqrs) throw crearError('No se encontró la solicitud PQRS', 404);
    if (pqrs.estado === 'Resuelto') {
        throw crearError('Una solicitud resuelta no se puede modificar', 409);
    }

    pqrs.estado = datos.estado;
    pqrs.respuesta = datos.respuesta;
    pqrs.atendidaPor = usuarioAutenticado._id;
    pqrs.respondidaEn = datos.respuesta ? new Date() : null;
    await pqrs.save();

    return serializarPqrs(await poblarCliente(Pqrs.findById(pqrs._id)));
};
