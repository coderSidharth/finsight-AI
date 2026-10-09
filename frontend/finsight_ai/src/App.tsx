import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import Navbar from './components/Navbar.tsx';
import SplashScreen from './pages/SplashScreen.tsx';
import LoginScreen from './pages/LoginScreen.tsx';
import RegisterScreen from './pages/RegisterScreen.tsx';
import HomeScreen from './pages/HomeScreen.tsx';
import CalculatorScreen from './pages/TaxCalculatorPage.tsx';
import FilesScreen from './pages/FilesScreen.tsx';
import HistoryScreen from './pages/HistoryScren.tsx';
import AdminPage from './pages/AdminPage.tsx';
import { AuthProvider } from './contexts/AuthContext.tsx';

function ProtectedRoute({ adminOnly = false }: { adminOnly?: boolean }) {
  const token = localStorage.getItem('token');
  if (!token) return <Navigate to="/login" />;
  
  if (adminOnly) {
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      if (payload.role?.toLowerCase() !== 'admin') {
        return <Navigate to="/home" />;
      }
    } catch {
      return <Navigate to="/login" />;
    }
  }
  
  return <Outlet />;
}

function Layout() {
  return (
    <div className="screen">
      <div className="mesh-bg" />
      <Navbar />
      <Outlet />
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<SplashScreen />} />
          <Route path="/login" element={<LoginScreen />} />
          <Route path="/register" element={<RegisterScreen />} />
          
          <Route element={<Layout />}>
            <Route element={<ProtectedRoute />}>
              <Route path="/home" element={<HomeScreen />} />
              <Route path="/calculator" element={<CalculatorScreen onAddHistory={() => {}} />} />
              <Route path="/files" element={<FilesScreen />} />
              <Route path="/history" element={<HistoryScreen />} />
            </Route>
            
            <Route element={<ProtectedRoute adminOnly />}>
              <Route path="/admin" element={<AdminPage />} />
            </Route>
          </Route>
          
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;