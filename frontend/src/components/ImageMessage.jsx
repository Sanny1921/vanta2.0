import { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import e2ee from '../services/e2ee';
import '../css/ImageMessage.css';

const BASE_URL = import.meta.env.VITE_API_URL || import.meta.env.VITE_SOCKET_URL || window.location.origin;

// Block the save/open routes a browser offers for an image (long-press on
// mobile, right-click on desktop, drag out). This is a deterrent, not a
// guarantee: screenshots and browser devtools cannot be blocked on the web.
const blockSave = (e) => {
  e.preventDefault();
};

export default function ImageMessage({ src, messageId, roomId }) {
  const [imageUrl, setImageUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  // Fetch the secure image file as a Blob and create a local Object URL.
  // The photo only ever exists in memory inside the chat: it is never given
  // a downloadable URL and no-store caching keeps it out of disk caches.
  useEffect(() => {
    let active = true;
    let objectUrl = null;

    const fetchImage = async () => {
      try {
        const cleanBaseUrl = BASE_URL.replace(/\/+$/, '');
        const iv = e2ee.mediaIvFromUrl(src);
        const plainSrc = e2ee.stripFragment(src);
        const fetchUrl = plainSrc.startsWith('http') ? plainSrc : `${cleanBaseUrl}${plainSrc}`;

        const roomUserId = sessionStorage.getItem('vanta_room_user_id');
        if (!roomUserId) {
          throw new Error('Room user ID not found in session.');
        }

        const response = await fetch(fetchUrl, {
          method: 'GET',
          headers: {
            'x-room-user-id': roomUserId
          }
        });

        if (!response.ok) {
          throw new Error(`Server returned ${response.status}`);
        }

        let blob = await response.blob();

        // A photo that was encrypted in the sender's browser arrives as ciphertext: decrypt it
        // here, in memory. Nothing readable ever comes back from the server.
        if (iv) {
          const plain = await e2ee.decryptMedia(
            roomId,
            iv,
            new Uint8Array(await blob.arrayBuffer())
          );
          if (!plain) throw new Error('Could not decrypt this photo.');
          blob = new Blob([plain], { type: response.headers.get('content-type') || 'image/jpeg' });
        }

        if (!active) return;

        objectUrl = URL.createObjectURL(blob);
        setImageUrl(objectUrl);
        setLoading(false);
      } catch (err) {
        console.error('[ImageMessage] Failed to load image:', err);
        if (active) {
          setError(true);
          setLoading(false);
        }
      }
    };

    fetchImage();

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src, roomId]);

  // Close the in-chat zoom on Escape
  useEffect(() => {
    if (!zoomed) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setZoomed(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomed]);

  if (error) {
    return <div className="image-message-error">Photo unavailable</div>;
  }

  if (loading) {
    return (
      <div className="image-message-loading">
        <div className="image-message-spinner" />
      </div>
    );
  }

  return (
    <>
      <img
        src={imageUrl}
        alt="Photo"
        className="image-message-img"
        data-message-id={messageId}
        draggable={false}
        onContextMenu={blockSave}
        onDragStart={blockSave}
        onClick={() => setZoomed(true)}
      />
      {zoomed && (
        <div
          className="image-message-lightbox"
          onClick={() => setZoomed(false)}
          onContextMenu={blockSave}
        >
          <img
            src={imageUrl}
            alt="Photo"
            className="image-message-zoomed"
            draggable={false}
            onContextMenu={blockSave}
            onDragStart={blockSave}
          />
        </div>
      )}
    </>
  );
}

ImageMessage.propTypes = {
  roomId: PropTypes.string,
  src: PropTypes.string.isRequired,
  messageId: PropTypes.string
};
