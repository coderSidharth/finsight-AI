const AuthService = require('../services/authService');
const User = require('../models/user');

const authenticate = async (req, res, next) => {
    try {
        const token = req.header('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
        if (!token) {
            return res.status(401).json({ error: 'Access denied' });
        }

        const decoded = AuthService.verifyToken(token);
        const user = await User.findById(decoded.id);
        if (!user?.id) {
            return res.status(401).json({ error: 'User not found' });
        }

        req.user = { id: user.id, name: user.name, email: user.email, role: user.role };
        next();
    } catch (error) {
        res.status(401).json({ error: 'Invalid token' });
    }
};

const authorize = (roles) => {
    return (req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Access denied' });
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ error: 'Insufficient permissions' });
        }
        next();
    };
};

module.exports = { authenticate, authorize };
