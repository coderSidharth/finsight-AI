import { api } from '../api';
import {useState} from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

function RegisterScreen() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (loading) return;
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
      };
      const resp = await axios.post(api + '/auth/register', payload);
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
        <form className="auth-card" onSubmit={event => {
          event.preventDefault();
          void handleRegister();
        }}>
          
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
          <button className="btn-primary" disabled={loading} type="submit">
             {loading ? 'Creating account...' : 'Register'}
          </button>
          <div className="auth-footer">Already have an account? <a onClick={() => navigate("/login")}>Login</a></div>
        </form>
      </div>
    </div>
  );
}
export default RegisterScreen;
