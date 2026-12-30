const express = require('express');
const cors = require('cors');
const { ReceiptError } = require('./services/receiptInput');

require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors({
    origin: (origin, callback) => callback(null, true),
    credentials: true // Adjust as needed for frontend URL
}));
app.use(express.json());

// Routes
const authRoutes = require('./routes/authRoutes');
const receiptRoutes = require('./routes/receiptRoutes');
const taxRoutes = require('./routes/taxRoutes');
const reportRoutes = require('./routes/reportRoutes');
app.use('/api/auth', authRoutes);
app.use('/api/', receiptRoutes);
app.use('/api/tax', taxRoutes);
app.use('/api/reports',reportRoutes);

app.get('/', (req, res) => {
    res.json({ message: 'Welcome to Finsight AI Backend' });
});

app.get('/api/health', (req, res) => {
    res.json({ status: 'Server is running' });
});

// Error handling middleware
app.use((err, req, res, next) => {
    if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ success: false, type: 'FILE_TOO_LARGE', error: 'Choose a file up to 10 MB.' });
    }
    if (err instanceof ReceiptError) {
        return res.status(err.status).json({ success: false, type: err.type, error: err.message });
    }
    if (res.headersSent) return next(err);
    console.error('Request failed', req.method, err.name);
    res.status(500).json({ error: 'Something went wrong' });
});

// Start server
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
