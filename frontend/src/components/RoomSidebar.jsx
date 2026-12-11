import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';

const pad = (n) => String(n).padStart(2, '0');

const formatClock = (ms) => {
  if (ms === null || ms === undefined) return '--:--';
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`;
};

export default function RoomSidebar({
  roomId,
  settings,
  participants,
  roomUserId,
  isHost,
  totalUsers,
  onCopyInvite,
  onShowManageUsers,
  onShowDetails,
  onTerminate
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const lifespanMinutes = settings?.roomLifespanMinutes || 0;
  const autoDeleteMinutes = settings?.autoDeleteMinutes;
  const createdAt = settings?.createdAt || null;

  const remaining = useMemo(() => {
    if (!createdAt || !lifespanMinutes) return null;
    return Math.max(0, createdAt + lifespanMinutes * 60000 - now);
  }, [createdAt, lifespanMinutes, now]);

  const progress = createdAt && lifespanMinutes
    ? Math.min(100, Math.max(0, (remaining / (lifespanMinutes * 60000)) * 100))
    : 100;

  const closesAt = createdAt && lifespanMinutes
    ? new Date(createdAt + lifespanMinutes * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '--';

  return (
    <aside className="soft-sidebar">
      <div className="soft-card">
        <h5>Room</h5>
        <div className="soft-timer">
          <b>{formatClock(remaining)}</b>
          <span>until this room closes</span>
        </div>
        <div className="soft-progress"><i style={{ width: `${progress}%` }} /></div>
        <div className="soft-kv"><span>Messages</span><b>{autoDeleteMinutes === 0 ? 'kept until close' : `delete after ${autoDeleteMinutes || 1} min`}</b></div>
        <div className="soft-kv"><span>Lifespan</span><b>{lifespanMinutes || 30} min</b></div>
        <div className="soft-kv"><span>Closes at</span><b>{closesAt}</b></div>
        <div className="soft-kv"><span>Password</span><b>{settings?.hasPassword ? 'on' : 'off'}</b></div>
      </div>

      <div className="soft-card">
        <h5>In the room · {totalUsers} of {settings?.maxUsers || 15}</h5>
        <div className="soft-people">
          {(participants || []).map((p) => (
            <div className="soft-person" key={p.roomUserId}>
              <span className={`soft-av ${p.isHost ? 'host' : ''}`}>
                {(p.displayName || '?').trim().charAt(0).toUpperCase()}
              </span>
              <span className="soft-name">
                {p.displayName}
                {p.roomUserId === roomUserId ? ' (you)' : ''}
              </span>
              {p.isHost && <span className="soft-tag">Host</span>}
              <span className="soft-online" />
            </div>
          ))}
        </div>
      </div>

      <div className="soft-card">
        <h5>Invite</h5>
        <div className="soft-invite">
          <span className="soft-link">/join/{roomId}</span>
          <button type="button" className="soft-icon-btn" onClick={onCopyInvite} title="Copy invite link">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="9" y="9" width="12" height="12" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          </button>
        </div>
      </div>

      {isHost && (
        <div className="soft-card soft-host">
          <h5>Host controls</h5>
          <button type="button" className="soft-action" onClick={onShowManageUsers}>
            <span>Remove a member</span><b>Manage</b>
          </button>
          <button type="button" className="soft-action" onClick={onShowDetails}>
            <span>Room details</span><b>View</b>
          </button>
          <button type="button" className="soft-action danger" onClick={onTerminate}>
            <span>Close room now</span><b>End</b>
          </button>
        </div>
      )}

      <div className="soft-made">Made by KREATION</div>
    </aside>
  );
}

RoomSidebar.propTypes = {
  roomId: PropTypes.string.isRequired,
  settings: PropTypes.object,
  participants: PropTypes.arrayOf(PropTypes.object),
  roomUserId: PropTypes.string,
  isHost: PropTypes.bool,
  totalUsers: PropTypes.number,
  onCopyInvite: PropTypes.func,
  onShowManageUsers: PropTypes.func,
  onShowDetails: PropTypes.func,
  onTerminate: PropTypes.func
};
