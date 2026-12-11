import { useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { VIDEO_MODES, VIDEO_MODE_ORDER } from '../hooks/useVideoCall';
import { IconX, IconMic, IconMicOff, IconVideo, IconVideoOff, IconPhoneOff, IconSignal } from './icons';
import '../css/VideoCall.css';

const initials = (name = '') => {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
};

function VideoTile({ item }) {
  const videoRef = useRef(null);
  const publication = item.cameraPublication;
  const track = publication && !publication.isMuted ? publication.track : null;

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return undefined;
    if (!track) {
      element.srcObject = null;
      return undefined;
    }
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);

  return (
    <div
      className={`video-tile${track ? ' has-video' : ''}${item.speaking ? ' speaking' : ''}`}
      data-local={item.isLocal ? 'true' : 'false'}
    >
      <video ref={videoRef} autoPlay playsInline muted={item.isLocal} />
      {!track && (
        <div className="video-tile-avatar" aria-hidden="true">
          <span>{initials(item.name)}</span>
        </div>
      )}
      <span className="video-tile-name">
        {item.name}
        {item.isLocal ? ' (you)' : ''}
      </span>
      {!item.micOn && (
        <span className="video-tile-mic" title="Microphone off">
          <IconMicOff size={12} />
        </span>
      )}
    </div>
  );
}

VideoTile.propTypes = {
  item: PropTypes.shape({
    identity: PropTypes.string,
    name: PropTypes.string,
    isLocal: PropTypes.bool,
    micOn: PropTypes.bool,
    camOn: PropTypes.bool,
    speaking: PropTypes.bool,
    cameraPublication: PropTypes.object
  }).isRequired
};

export default function VideoCallPanel({ open, onClose, call, displayName, roomName }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const joined = call.status === 'joined';
  const joining = call.status === 'joining';
  const count = call.participants.length;
  const activeMode = VIDEO_MODES[call.mode] || VIDEO_MODES.saver;

  return (
    <div className="video-call-overlay" role="dialog" aria-modal="true" aria-label="Video call">
      <div className={`video-call-sheet${joined ? ' joined' : ''}`}>
        <div className="vc-head">
          <div className="vc-head-left">
            <span className={`vc-dot${joined ? ' live' : ''}`} aria-hidden="true" />
            <h2>Video call</h2>
            {joined && <span className="vc-count">{count}</span>}
            {roomName && <span className="vc-room">{roomName}</span>}
          </div>
          <div className="vc-head-right">
            {joined && call.mode === 'saver' && (
              <span className="vc-chip">
                <IconSignal size={13} />
                Data saver
              </span>
            )}
            <button type="button" className="vc-icon-btn" onClick={onClose} aria-label="Close video call panel">
              <IconX size={15} />
            </button>
          </div>
        </div>

        {!joined && (
          <div className="vc-prejoin">
            <div className="vc-prejoin-avatar" aria-hidden="true">{initials(displayName)}</div>
            <h3>Join the video call</h3>
            <p className="vc-prejoin-note">
              Joins with audio only and your camera off, so it stays light on mobile data.
              Turn the camera on when you want to be seen.
            </p>

            <div className="vc-mode-picker" role="group" aria-label="Video quality">
              {VIDEO_MODE_ORDER.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`vc-mode-option${call.mode === key ? ' active' : ''}`}
                  onClick={() => call.changeMode(key)}
                  aria-pressed={call.mode === key}
                >
                  <span className="vc-mode-title">{VIDEO_MODES[key].short}</span>
                  <span className="vc-mode-hint">{VIDEO_MODES[key].hint}</span>
                </button>
              ))}
            </div>

            {call.error && <p className="vc-error">{call.error}</p>}

            <div className="vc-prejoin-actions">
              <button
                type="button"
                className="vc-primary"
                onClick={() => call.join({ withCamera: false })}
                disabled={joining}
              >
                <IconMic size={16} />
                {joining ? 'Joining…' : 'Join audio only'}
              </button>
              <button
                type="button"
                className="vc-secondary"
                onClick={() => call.join({ withCamera: true })}
                disabled={joining}
              >
                <IconVideo size={16} />
                Join with camera
              </button>
            </div>
          </div>
        )}

        {joined && (
          <>
            <div className="video-grid" data-count={count}>
              {call.participants.map((item) => (
                <VideoTile key={item.identity} item={item} />
              ))}
            </div>

            <div className="vc-controls">
              <button
                type="button"
                className={`vc-btn${call.micOn ? '' : ' active'}`}
                onClick={call.toggleMic}
                aria-pressed={!call.micOn}
                title={call.micOn ? 'Mute microphone' : 'Unmute microphone'}
              >
                {call.micOn ? <IconMic size={18} /> : <IconMicOff size={18} />}
                <span>{call.micOn ? 'Mute' : 'Unmute'}</span>
              </button>

              <button
                type="button"
                className={`vc-btn${call.camOn ? ' active' : ''}`}
                onClick={call.toggleCamera}
                aria-pressed={call.camOn}
                title={call.camOn ? 'Turn camera off' : 'Turn camera on'}
              >
                {call.camOn ? <IconVideo size={18} /> : <IconVideoOff size={18} />}
                <span>{call.camOn ? 'Camera off' : 'Camera on'}</span>
              </button>

              <div className="vc-modes" role="group" aria-label="Video quality">
                {VIDEO_MODE_ORDER.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`vc-mode-pill${call.mode === key ? ' active' : ''}`}
                    onClick={() => call.changeMode(key)}
                    aria-pressed={call.mode === key}
                    title={VIDEO_MODES[key].hint}
                  >
                    {VIDEO_MODES[key].short}
                  </button>
                ))}
              </div>

              <button type="button" className="vc-btn danger" onClick={call.leave} title="Leave the call">
                <IconPhoneOff size={18} />
                <span>Leave</span>
              </button>
            </div>
          </>
        )}

        {!joined && (
          <p className="vc-footnote">
            {activeMode.hint} · Audio uses about 15 MB an hour
          </p>
        )}
      </div>
    </div>
  );
}

VideoCallPanel.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  displayName: PropTypes.string,
  roomName: PropTypes.string,
  call: PropTypes.shape({
    status: PropTypes.string,
    error: PropTypes.string,
    participants: PropTypes.array,
    micOn: PropTypes.bool,
    camOn: PropTypes.bool,
    mode: PropTypes.string,
    join: PropTypes.func.isRequired,
    leave: PropTypes.func.isRequired,
    toggleMic: PropTypes.func.isRequired,
    toggleCamera: PropTypes.func.isRequired,
    changeMode: PropTypes.func.isRequired
  }).isRequired
};
