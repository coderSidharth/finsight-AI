const multer = require('multer');
const path = require('node:path');
const { localStorage } = require('../services/receiptFiles');
const { ReceiptError } = require('../services/receiptInput');

// Only receipt storage uses this optional integration.
const useCloud = process.env.CLOUDINARY_NAME && process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET;
const storage = useCloud ? require('../config/cloudinary').storage : localStorage();

const types = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.pdf': 'application/pdf' };

module.exports = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter(req, file, done) {
        if (types[path.extname(file.originalname).toLowerCase()] !== file.mimetype) {
            return done(new ReceiptError(415, 'UNSUPPORTED_FILE', 'Select a PDF, PNG or JPG file.'));
        }
        done(null, true);
    },
});
