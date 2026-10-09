const multer = require("multer");
const path = require("path");

let storage;
if (process.env.CLOUDINARY_API_KEY) {
    const cloudinaryConfig = require("../config/cloudinary.js");
    storage = cloudinaryConfig.storage;
} else {
    storage = multer.diskStorage({
        destination: function (req, file, cb) {
            cb(null, 'uploads/')
        },
        filename: function (req, file, cb) {
            cb(null, Date.now() + path.extname(file.originalname))
        }
    });
}

const upload = multer({ storage });

module.exports = upload;