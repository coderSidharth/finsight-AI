const AuthService = require('../services/authService');

const register = async (req, res) => {
    try {
        if (req.body?.role !== undefined && req.body.role !== 'user') {
            return res.status(403).json({ error: 'Public registration is limited to user accounts.' });
        }
        const { name, email, password } = req.body;
        const result = await AuthService.register({ name, email, password });
        res.status(201).json(result);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};

const login = async (req, res) => {
    try {
        const { email, password } = req.body;
        const result = await AuthService.login(email, password);
        res.json(result);
    } catch (error) {
        res.status(401).json({ error: error.message });
    }
};

const getProfile = async (req, res) => {
    try {
        const user = req.user;
        res.json(user);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
};

module.exports = { register, login, getProfile };
