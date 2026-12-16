import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { RoomProvider } from './context/RoomContext';
import { UIProvider } from './context/UIContext';
import { subscribeNotificationRouting } from './services/notificationRouter';
import Home from './pages/Home';
import Room from './pages/Room';
import PasswordVerify from './pages/PasswordVerify';
import './App.css';
import './css/UI.css';

// A tapped notification asks the tab to open a room. Routing it here keeps the socket and
// the member session alive instead of reloading the page onto the join form.
function NotificationRouter() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => subscribeNotificationRouting((roomId) => {
    const target = `/room/${roomId}`;
    if (location.pathname.toUpperCase() === target) return;
    navigate(target);
  }), [navigate, location.pathname]);

  return null;
}

function App() {
  const basename = import.meta.env.BASE_URL.replace(/\/$/, '');

  return (
    <BrowserRouter basename={basename}>
      <NotificationRouter />
      <RoomProvider>
        <UIProvider>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/join/:roomId" element={<Home />} />
            <Route path="/room/:roomId" element={<Room />} />
            <Route path="/join/:roomId/password" element={<PasswordVerify />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </UIProvider>
      </RoomProvider>
    </BrowserRouter>
  );
}

export default App;
