import PropTypes from 'prop-types';
import { IconBell, IconX } from './icons';

/**
 * In-app ask for browser notification permission. Shown when notifications are switched on in
 * the room but the browser has not granted permission yet. The browser prompt itself only opens
 * from the button, never on first paint.
 */
export default function NotificationPrompt({ permission, onEnable, onDismiss }) {
  const blocked = permission === 'denied';
  return (
    <div className="notif-prompt" role="status">
      <span className="notif-prompt-icon">
        <IconBell size={16} />
      </span>
      <div className="notif-prompt-text">
        <strong>{blocked ? 'Notifications are blocked' : 'Get pinged when a message arrives'}</strong>
        <span>
          {blocked
            ? 'Chrome will not ask again. Open the lock icon in the address bar, set Notifications to Allow, then reload.'
            : 'Allow browser notifications so a reply reaches you when this tab is in the background.'}
        </span>
      </div>
      {!blocked && (
        <button type="button" className="notif-prompt-btn" onClick={onEnable}>
          Turn on
        </button>
      )}
      <button type="button" className="notif-prompt-close" onClick={onDismiss} aria-label="Dismiss">
        <IconX size={14} />
      </button>
    </div>
  );
}

NotificationPrompt.propTypes = {
  permission: PropTypes.string,
  onEnable: PropTypes.func.isRequired,
  onDismiss: PropTypes.func.isRequired
};
