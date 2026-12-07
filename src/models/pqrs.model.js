import mongoose from 'mongoose';

const pqrsSchema = new mongoose.Schema({
    cliente: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Cliente',
        required: true,
        index: true
    },
    usuario: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Usuario',
        required: true
    },
    solicitaHistoriaClinica: { type: Boolean, default: false },
    mascotaHistoriaClinica: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Mascota',
        default: null
    },
    tipo: {
        type: String,
        enum: ['Petición', 'Queja', 'Reclamo', 'Sugerencia'],
        required: true
    },
    asunto: { type: String, required: true, trim: true, maxlength: 160 },
    descripcion: { type: String, required: true, trim: true, maxlength: 5000 },
    fecha: { type: Date, required: true, default: Date.now },
    estado: {
        type: String,
        enum: ['Pendiente', 'En proceso', 'Resuelto'],
        default: 'Pendiente',
        index: true
    },
    respuesta: { type: String, trim: true, maxlength: 5000, default: '' },
    atendidaPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
    respondidaEn: { type: Date, default: null }
}, { timestamps: true, collection: 'pqrs' });

pqrsSchema.index({ cliente: 1, createdAt: -1 });
pqrsSchema.index({ estado: 1, createdAt: -1 });

export default mongoose.model('Pqrs', pqrsSchema);
