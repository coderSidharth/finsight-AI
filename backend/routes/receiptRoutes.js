const express = require("express");
const router = express.Router();
const { authenticate } = require("../middleware/authMiddleware.js");
const { uploadReceipt, getAllReceipts, deleteReceipt, downloadReceipt } = require("../controllers/receiptController.js");
const upload = require("../middleware/upload.js");

router.post("/upload", authenticate, upload.single("receipt"), uploadReceipt);
router.get("/receipts", authenticate, getAllReceipts);
router.get("/receipts/:id/file", authenticate, downloadReceipt);
router.delete("/receipts/:id", authenticate, deleteReceipt);

module.exports = router;
