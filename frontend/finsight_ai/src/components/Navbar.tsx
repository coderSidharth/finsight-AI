import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const screen = location.pathname.substring(1);
  
  let initials = "U";
  let role = "user";
  try {
    const token = localStorage.getItem('token');
    if (token) {
      const payload = JSON.parse(atob(token.split('.')[1]));
      role = payload.role?.toLowerCase() || "user";
      const name = payload.name || "User";
      const parts = name.trim().split(' ');
      if (parts.length > 1) {
        initials = parts[0][0].toUpperCase() + parts[1][0].toUpperCase();
      } else {
        initials = parts[0][0].toUpperCase();
      }
    }
  } catch {
    // Ignore malformed token payloads and keep default initials.
  }

  const handleSignOut = () => {
    localStorage.removeItem('token');
    navigate("/");
  };

  const handleDelete = () => {
    if(window.confirm("Are you sure you want to delete your account?")) {
      localStorage.removeItem('token');
      navigate("/");
    }
  };

  return (
    <div className="navbar-wrapper">
      <nav className="navbar">
        <div className="navbar-brand">Finsight <span>AI</span></div>
        <div className="navbar-links">
          {(["home","calculator","history","files", ...(role === 'admin' ? ["admin"] : [])]).map(s => (
            <button key={s} className={`nav-link ${screen === s ? "underline" : ""}`} onClick={() => navigate(`/${s}`)}>
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
          
          <div className="navbar-menu-anchor">
            <button 
              className="navbar-user" 
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {initials}
            </button>
            
            {menuOpen && (
              <div className="navbar-menu-dropdown">
                <button 
                  onClick={handleSignOut} 
                  style={{ display: 'block', width: '100%', padding: '10px 20px', border: 'none', background: 'none', textAlign: 'left', cursor: 'pointer', color: '#111827', fontSize: '0.88rem', fontWeight: 600, transition: 'background 0.2s' }}
                  onMouseOver={(e) => e.currentTarget.style.background = 'rgba(13, 110, 253, 0.05)'}
                  onMouseOut={(e) => e.currentTarget.style.background = 'none'}
                >
                  Sign Out
                </button>
                <button 
                  onClick={handleDelete} 
                  style={{ display: 'block', width: '100%', padding: '10px 20px', border: 'none', background: 'none', textAlign: 'left', cursor: 'pointer', color: '#dc2626', fontSize: '0.88rem', fontWeight: 600, transition: 'background 0.2s' }}
                  onMouseOver={(e) => e.currentTarget.style.background = 'rgba(220, 38, 38, 0.05)'}
                  onMouseOut={(e) => e.currentTarget.style.background = 'none'}
                >
                  Delete
                </button>
              </div>
            )}
          </div>
        </div>
      </nav>
    </div>
  );
}
export default Navbar;