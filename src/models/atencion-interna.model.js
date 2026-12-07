import mongoose from 'mongoose';

const atencionInternaSchema = new mongoose.Schema({
    mascota: { type: mongoose.Schema.Types.ObjectId, ref: 'Mascota', required: true, index: true },
    cliente: { type: mongoose.Schema.Types.ObjectId, ref: 'Cliente', required: true, index: true },
    veterinario: { type: mongoose.Schema.Types.ObjectId, ref: 'Empleado', required: true, index: true },
    motivo: { type: String, required: true, trim: true, maxlength: 500 },
    diagnostico: { type: String, trim: true, maxlength: 5000, default: '' },
    notas: { type: String, trim: true, maxlength: 5000, default: '' },
    costo: { type: Number, required: true, min: 0 },
    estado: {
        type: String,
        enum: ['PENDIENTE', 'EN_ATENCION', 'ATENDIDA', 'CANCELADA'],
        default: 'PENDIENTE',
        index: true
    },
    creadaPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true }
}, { timestamps: true, collection: 'atenciones_internas' });

atencionInternaSchema.index({ veterinario: 1, createdAt: -1 });
export default mongoose.model('AtencionInterna', atencionInternaSchema);
