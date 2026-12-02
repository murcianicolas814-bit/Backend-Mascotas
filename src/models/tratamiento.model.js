import mongoose from 'mongoose';

const tratamientoSchema = new mongoose.Schema({
    consulta: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Consulta',
        required: true,
        index: true
    },
    cita: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Cita',
        required: true
    },
    mascota: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Mascota',
        required: true,
        index: true
    },
    cliente: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Cliente',
        required: true,
        index: true
    },
    veterinario: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Empleado',
        required: true,
        index: true
    },
    nombre: { type: String, required: true, trim: true, maxlength: 120 },
    dosis: { type: String, trim: true, maxlength: 120 },
    frecuencia: { type: String, trim: true, maxlength: 120 },
    duracionDias: { type: Number, required: true, min: 1, max: 3650 },
    via: {
        type: String,
        enum: ['Oral', 'Oftálmica', 'Ótica', 'Tópica', 'Inyectable', 'Subcutánea'],
        default: 'Oral'
    },
    indicaciones: { type: String, trim: true, maxlength: 1000 },
    inicio: { type: Date, required: true, default: Date.now },
    estado: {
        type: String,
        enum: ['En curso', 'Finalizado', 'Suspendido'],
        default: 'En curso',
        index: true
    }
}, { timestamps: true, collection: 'tratamientos' });

tratamientoSchema.index({ mascota: 1, inicio: -1 });
tratamientoSchema.index({ cliente: 1, inicio: -1 });
tratamientoSchema.index({ veterinario: 1, inicio: -1 });

export default mongoose.model('Tratamiento', tratamientoSchema);
