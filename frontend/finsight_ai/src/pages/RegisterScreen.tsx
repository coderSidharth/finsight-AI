import {useState} from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import type { Role } from '../types/index.ts';

function RegisterScreen() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<Role>("User");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (!email || !password || !username) {
      setError("Please fill in all fields");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const payload = {
        name: username,
        email,
        password,
        role: role.toLowerCase()
      };
      const resp = await axios.post((import.meta.env.VITE_API_URL || 'https://finsightai.onrender.com') + '/api/auth/register', payload);
      if (resp.data.token) {
        localStorage.setItem('token', resp.data.token);
        navigate("/home");
      } else {
        setError("Registration succeeded but no token received. Please try logging in.");
      }
    } catch (err: any) {
      const msg = err.response?.data?.error || err.message || "Registration failed";
      if (msg.includes("duplicate key") || msg.includes("already exists") || msg.includes("unique")) {
        setError("An account with this email already exists. Please login instead.");
      } else if (msg.includes("connect") || msg.includes("ECONNREFUSED") || msg.includes("Network")) {
        setError("Cannot reach the server. Please make sure the backend is running.");
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="screen">
      <div className="mesh-bg" />
      <div className="auth-screen">
        <div className="auth-title">Finsight <span>AI</span></div>
        <div className="auth-card">
          
          {error && (
            <div style={{ 
              color: '#dc2626', 
              background: '#fef2f2', 
              border: '1px solid #fecaca', 
              borderRadius: '8px', 
              padding: '10px 14px', 
              textAlign: 'center', 
              marginBottom: '16px', 
              fontSize: '0.85rem', 
              fontWeight: 600 
            }}>
              {error}
            </div>
          )}

          <div className="field-group">
            <span className="field-label">Username</span>
            <input className="input" type="text" placeholder="Your name" value={username} onChange={e => setUsername(e.target.value)} />
          </div>
          <div className="field-group">
            <span className="field-label">Email</span>
            <input className="input" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} />
          </div>
          <div className="field-group">
            <span className="field-label">Password</span>
            <input className="input" type="password" placeholder="Min 6 characters" value={password} onChange={e => setPassword(e.target.value)} />
          </div>
          <div className="field-group">
            <span className="field-label">Role</span>
            <select className="select" value={role} onChange={e => setRole(e.target.value as Role)}>
              <option value="User">User</option>
              <option value="Admin">Admin</option>
            </select>
          </div>
          <button className="btn-primary" disabled={loading} onClick={handleRegister}>
             {loading ? 'Creating account...' : 'Register'}
          </button>
          <div className="auth-footer">Already have an account? <a onClick={() => navigate("/login")}>Login</a></div>
        </div>
      </div>
    </div>
  );
}
export default RegisterScreen;