import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import QRCode from 'qrcode';
import { useUI } from '../context/UIContext';

// QR code + share button for a room invite link
export default function InviteShare({ url, roomName }) {
  const [qr, setQr] = useState('');
  const { showToast } = useUI();

  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: '#0f172a', light: '#ffffff' } })
      .then(d => { if (alive) setQr(d); })
      .catch(() => {});
    return () => { alive = false; };
  }, [url]);

  const share = async () => {
    const text = roomName ? `Join "${roomName}" on VANTA` : 'Join my VANTA room';
    if (navigator.share) {
      try {
        await navigator.share({ title: 'VANTA', text, url });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('Invite link copied!', 'success');
    } catch (e) {
      showToast('Could not share. Copy the link manually.', 'error');
    }
  };

  return (
    <div className="invite-share">
      {qr && <img className="invite-qr" src={qr} alt="QR code for the invite link" width="180" height="180" />}
      <p className="invite-qr-hint">Scan to join</p>
      <button type="button" className="btn-secondary invite-share-btn" onClick={share}>Share invite</button>
    </div>
  );
}

InviteShare.propTypes = {
  url: PropTypes.string.isRequired,
  roomName: PropTypes.string
};
