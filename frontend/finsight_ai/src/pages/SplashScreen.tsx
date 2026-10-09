import { useNavigate } from 'react-router-dom';

function SplashScreen() {
    const navigate = useNavigate();
    return (
      <div className="screen">
        <div className="mesh-bg" />
        <div className="splash-screen">
          <div className="splash-logo">Finsight <span>AI</span></div>
          <div className="splash-sub">AI-Powered Finance &amp; Tax Intelligence</div>
          <div className="splash-btns">
            <button className="splash-btn-primary" onClick={() => navigate("/login")}>Login</button>
            <button className="splash-btn-ghost" onClick={() => navigate("/register")}>Register</button>
          </div>
        </div>
      </div>
    );
}
export default SplashScreen;