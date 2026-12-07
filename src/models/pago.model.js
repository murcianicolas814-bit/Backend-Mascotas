import mongoose from 'mongoose';

const pagoSchema = new mongoose.Schema({
    numeroFactura: { type: String, required: true, unique: true, index: true },
    cita: { type: mongoose.Schema.Types.ObjectId, ref: 'Cita', default: null, index: true },
    consulta: { type: mongoose.Schema.Types.ObjectId, ref: 'Consulta', default: null, index: true },
    atencionInterna: { type: mongoose.Schema.Types.ObjectId, ref: 'AtencionInterna', default: null, index: true },
    monto: { type: Number, required: true, min: 0.01 },
    metodo: {
        type: String,
        enum: ['EFECTIVO', 'TARJETA', 'TRANSFERENCIA'],
        required: true
    },
    estado: {
        type: String,
        enum: ['PENDIENTE', 'PAGADO'],
        default: 'PAGADO',
        index: true
    },
    fecha: { type: Date, required: true, default: Date.now },
    registradoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true }
}, { timestamps: true, collection: 'pagos' });

pagoSchema.pre('validate', function validarReferencia() {
    const referencias = [this.cita, this.consulta, this.atencionInterna].filter(Boolean);
    if (referencias.length !== 1) {
        this.invalidate('cita', 'El pago debe estar asociado a una cita, consulta o atención interna');
    }
});

export default mongoose.model('Pago', pagoSchema);
