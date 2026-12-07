import mongoose from 'mongoose';
import Cliente from '../models/auth/cliente.model.js';
import Mascota from '../models/mascota.model.js';
import Consulta from '../models/consulta.model.js';
import Pqrs from '../models/pqrs.model.js';
import { resolverPerfilCliente } from '../helpers/user-orchestrator.helper.js';
import { ROLES } from '../config/constant-roles.js';

const crearError = (message, status = 400) => Object.assign(new Error(message), { status });
const ROLES_ATENCION = [ROLES.ADMIN, ROLES.RECEPCIONISTA];
export const esSolicitudHistoriaClinica = ({ asunto = '', descripcion = '' }) => {
    const texto = `${asunto} ${descripcion}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    const historiaClinica = /(?:historia|historial)\s+(?:clinica|clinico|medica|medico)/;
    const negacion = /\b(?:no|nunca)\s+(?:necesito|solicito|requiero|quiero|deseo|pido)(?:\s+\w+){0,4}\s+(?:la\s+|una\s+)?(?:historia|historial)\s+(?:clinica|clinico|medica|medico)/;
    return historiaClinica.test(texto) && !negacion.test(texto);
};

const poblarCliente = (query) => query.populate({
    path: 'cliente',
    select: 'usuario',
    populate: { path: 'usuario', select: 'nombres apellidos' }
});

const poblarPqrs = (query) => poblarCliente(query)
    .populate('mascotaHistoriaClinica', 'nombre especie');

const serializarPqrs = (pqrs) => {
    const documento = pqrs.toObject();
    const persona = documento.cliente?.usuario;
    const historiaClinicaSolicitada = Boolean(
        documento.solicitaHistoriaClinica || esSolicitudHistoriaClinica(documento)
    );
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
        solicitaHistoriaClinica: historiaClinicaSolicitada,
        mascotaHistoriaClinica: documento.mascotaHistoriaClinica?._id
            ? {
                id: String(documento.mascotaHistoriaClinica._id),
                nombre: documento.mascotaHistoriaClinica.nombre,
                especie: documento.mascotaHistoriaClinica.especie
            }
            : null,
        historiaClinicaDisponible: Boolean(
            historiaClinicaSolicitada &&
            documento.mascotaHistoriaClinica?._id &&
            documento.estado === 'Resuelto'
        ),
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

    let mascotaHistoriaClinica = null;
    if (datos.solicitaHistoriaClinica) {
        mascotaHistoriaClinica = await Mascota.findOne({
            _id: datos.mascotaHistoriaClinica,
            cliente: cliente._id,
            activa: true
        });
        if (!mascotaHistoriaClinica) {
            throw crearError('La mascota seleccionada no pertenece a tu perfil o está inactiva', 404);
        }
    }

    const pqrs = await Pqrs.create({
        cliente: cliente._id,
        usuario: usuarioAutenticado._id,
        tipo: datos.tipo,
        asunto: datos.asunto,
        descripcion: datos.descripcion,
        solicitaHistoriaClinica: Boolean(datos.solicitaHistoriaClinica),
        mascotaHistoriaClinica: mascotaHistoriaClinica?._id || null
    });
    const creada = await poblarPqrs(Pqrs.findById(pqrs._id));
    return serializarPqrs(creada);
};

export const dbObtenerPqrs = async (usuario, paginacion = {}, filtros = {}) => {
    const query = await obtenerQueryAcceso(usuario);
    if (filtros.estado) query.estado = filtros.estado;

    const pagina = Math.max(1, Number.parseInt(paginacion.pagina, 10) || 1);
    const limite = Math.min(100, Math.max(1, Number.parseInt(paginacion.limite, 10) || 10));
    const [solicitudes, total] = await Promise.all([
        poblarPqrs(Pqrs.find(query))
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

    const solicitudHistoriaClinica = pqrs.solicitaHistoriaClinica || esSolicitudHistoriaClinica(pqrs);
    let mascotaHistoriaClinica = null;
    if (datos.mascotaHistoriaClinica) {
        mascotaHistoriaClinica = await Mascota.findOne({
            _id: datos.mascotaHistoriaClinica,
            cliente: pqrs.cliente
        });
        if (!mascotaHistoriaClinica) {
            throw crearError('La mascota seleccionada no pertenece al cliente de esta PQRS', 404);
        }
    }
    if (
        datos.estado === 'Resuelto' &&
        solicitudHistoriaClinica &&
        !mascotaHistoriaClinica &&
        !pqrs.mascotaHistoriaClinica
    ) {
        throw crearError('Selecciona la mascota para adjuntar su historia clínica antes de resolver la PQRS');
    }

    pqrs.estado = datos.estado;
    pqrs.respuesta = datos.respuesta;
    pqrs.atendidaPor = usuarioAutenticado._id;
    pqrs.respondidaEn = datos.respuesta ? new Date() : null;
    if (mascotaHistoriaClinica) {
        pqrs.solicitaHistoriaClinica = true;
        pqrs.mascotaHistoriaClinica = mascotaHistoriaClinica._id;
    } else if (solicitudHistoriaClinica) {
        pqrs.solicitaHistoriaClinica = true;
    }
    await pqrs.save();

    return serializarPqrs(await poblarPqrs(Pqrs.findById(pqrs._id)));
};

export const dbObtenerHistoriaClinicaPqrs = async (id, usuarioAutenticado) => {
    if (!mongoose.isValidObjectId(id)) throw crearError('id no tiene un formato válido');
    const pqrs = await Pqrs.findById(id);
    if (!pqrs) throw crearError('No se encontró la solicitud PQRS', 404);
    if (!pqrs.solicitaHistoriaClinica || !pqrs.mascotaHistoriaClinica) {
        throw crearError('Esta solicitud no incluye una historia clínica', 404);
    }
    if (pqrs.estado !== 'Resuelto') {
        throw crearError('La historia clínica estará disponible cuando la solicitud sea resuelta', 409);
    }

    if (usuarioAutenticado.rol === ROLES.CLIENTE) {
        const cliente = await resolverPerfilCliente(usuarioAutenticado._id);
        if (!cliente.activo || String(cliente._id) !== String(pqrs.cliente)) {
            throw crearError('No tienes permiso para descargar esta historia clínica', 403);
        }
    } else if (!ROLES_ATENCION.includes(usuarioAutenticado.rol)) {
        throw crearError('No tienes permiso para descargar esta historia clínica', 403);
    }

    const mascota = await Mascota.findOne({
        _id: pqrs.mascotaHistoriaClinica,
        cliente: pqrs.cliente
    }).select('nombre especie raza sexo fechaNacimiento');
    if (!mascota) throw crearError('No se encontró la mascota asociada a esta solicitud', 404);

    const cliente = await Cliente.findById(pqrs.cliente)
        .populate('usuario', 'nombres apellidos')
        .select('usuario');
    const consultas = await Consulta.find({
        mascota: mascota._id,
        cliente: pqrs.cliente
    })
        .sort({ fecha: 1, createdAt: 1 })
        .populate({
            path: 'cita',
            populate: { path: 'servicio', select: 'nombre' }
        })
        .populate({
            path: 'veterinario',
            populate: { path: 'usuario', select: 'nombres apellidos' }
        });

    return {
        mascota,
        nombreCliente: [
            cliente?.usuario?.nombres,
            cliente?.usuario?.apellidos
        ].filter(Boolean).join(' ').trim(),
        consultas
    };
};
