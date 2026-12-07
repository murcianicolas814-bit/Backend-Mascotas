import mongoose from 'mongoose';
import AtencionInterna from '../models/atencion-interna.model.js';
import Cita from '../models/cita.model.js';
import Consulta from '../models/consulta.model.js';
import Pago from '../models/pago.model.js';

const crearError = (message, status = 400) => Object.assign(new Error(message), { status });
const referenciales = ['cita', 'consulta', 'atencionInterna'];

const poblarPago = (query) => query
    .populate({
        path: 'cita',
        populate: [
            { path: 'mascota', select: 'nombre' },
            { path: 'cliente', populate: { path: 'usuario', select: 'nombres apellidos' } },
            { path: 'servicio', select: 'nombre' }
        ]
    })
    .populate({
        path: 'consulta',
        populate: [
            { path: 'mascota', select: 'nombre' },
            { path: 'cliente', populate: { path: 'usuario', select: 'nombres apellidos' } }
        ]
    })
    .populate({
        path: 'atencionInterna',
        populate: [
            { path: 'mascota', select: 'nombre' },
            { path: 'cliente', populate: { path: 'usuario', select: 'nombres apellidos' } }
        ]
    })
    .populate('registradoPor', 'nombres apellidos');

export const dbCrearPago = async (datos, usuarioId) => {
    const referencias = referenciales.filter((campo) => datos[campo]);
    if (referencias.length !== 1) {
        throw crearError('El pago debe estar vinculado a una cita, consulta o atención interna');
    }
    const modelos = { cita: Cita, consulta: Consulta, atencionInterna: AtencionInterna };
    const referencia = referencias[0];
    if (!mongoose.isValidObjectId(datos[referencia])) {
        throw crearError(`${referencia} no tiene un formato válido`);
    }
    if (!await modelos[referencia].exists({ _id: datos[referencia] })) {
        throw crearError('No se encontró el registro asociado al pago', 404);
    }
    const id = new mongoose.Types.ObjectId();
    const fechaFactura = new Date(datos.fecha || Date.now());
    const numeroFactura = `FAC-${fechaFactura.getFullYear()}-${id.toString().slice(-8).toUpperCase()}`;
    const pago = await Pago.create({
        _id: id,
        numeroFactura,
        ...Object.fromEntries(referenciales.map((campo) => [campo, datos[campo] || null])),
        monto: datos.monto,
        metodo: datos.metodo,
        estado: datos.estado || 'PAGADO',
        fecha: fechaFactura,
        registradoPor: usuarioId
    });
    return poblarPago(Pago.findById(pago._id));
};

export const dbObtenerPagos = async (paginacion = {}, filtros = {}) => {
    const query = {};
    if (filtros.estado) query.estado = filtros.estado;
    const pagina = Math.max(1, Number.parseInt(paginacion.pagina, 10) || 1);
    const limite = Math.min(100, Math.max(1, Number.parseInt(paginacion.limite, 10) || 10));
    const [pagos, total] = await Promise.all([
        poblarPago(Pago.find(query))
            .sort({ fecha: -1, createdAt: -1 })
            .skip((pagina - 1) * limite)
            .limit(limite),
        Pago.countDocuments(query)
    ]);
    return { pagos, total, pagina, limite, totalPaginas: Math.ceil(total / limite) };
};

export const dbObtenerPagoPorId = async (id) => {
    const pago = await poblarPago(Pago.findById(id));
    if (!pago) throw crearError('No se encontró el pago', 404);
    return pago;
};

export const dbMarcarPagoPagado = async (id) => {
    if (!mongoose.isValidObjectId(id)) throw crearError('id no tiene un formato válido');
    const pago = await Pago.findOneAndUpdate(
        { _id: id, estado: 'PENDIENTE' },
        { $set: { estado: 'PAGADO' } },
        { new: true, runValidators: true }
    );
    if (!pago) {
        if (!await Pago.exists({ _id: id })) throw crearError('No se encontró el pago', 404);
        throw crearError('El pago ya está marcado como pagado', 409);
    }
    return poblarPago(Pago.findById(pago._id));
};
