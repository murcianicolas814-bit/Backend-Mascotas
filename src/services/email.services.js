import nodemailer from 'nodemailer';

const requiredSmtpSettings = [
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASSWORD'
];

const createSmtpTransporter = () => {
    const missingSettings = requiredSmtpSettings.filter((setting) => !process.env[setting]);
    if (missingSettings.length > 0) {
        throw new Error(`Falta configurar SMTP: ${missingSettings.join(', ')}`);
    }

    const port = Number(process.env.SMTP_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('SMTP_PORT debe ser un puerto válido.');
    }

    const secure = process.env.SMTP_SECURE
        ? process.env.SMTP_SECURE.toLowerCase() === 'true'
        : port === 465;

    return nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure,
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASSWORD
        }
    });
};

const escapeHtml = (value = '') =>
    String(value).replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);

export const verifySmtpConnection = async () => {
    const transporter = createSmtpTransporter();
    try {
        await transporter.verify();
    } finally {
        transporter.close();
    }
};

export const sendPasswordResetEmail = async ({ to, nombre, resetUrl }) => {
    const transporter = createSmtpTransporter();

    const nombreSeguro = escapeHtml(nombre || 'usuario');
    const enlaceSeguro = escapeHtml(resetUrl);

    await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to,
        subject: 'Restablece tu contraseña de Zoolomascotas',
        text: `Hola ${nombre || 'usuario'},\n\nPara restablecer tu contraseña, abre este enlace (válido por 15 minutos):\n${resetUrl}\n\nSi no solicitaste este cambio, ignora este correo.`,
        html: `<p>Hola ${nombreSeguro},</p><p>Recibimos una solicitud para restablecer la contraseña de tu cuenta.</p><p><a href="${enlaceSeguro}">Restablecer contraseña</a></p><p>El enlace vence en 15 minutos. Si no solicitaste este cambio, ignora este correo.</p>`
    });
};
