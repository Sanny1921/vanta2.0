import { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import '../css/ImageMessage.css';

const BASE_URL = import.meta.env.VITE_API_URL || import.meta.env.VITE_SOCKET_URL || window.location.origin;

export default function ImageMessage({ src, messageId }) {
  const [imageUrl, setImageUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Fetch the secure image file as a Blob and create a local Object URL
  useEffect(() => {
    let active = true;
    let objectUrl = null;

    const fetchImage = async () => {
      try {
        const cleanBaseUrl = BASE_URL.replace(/\/+$/, '');
        const fetchUrl = src.startsWith('http') ? src : `${cleanBaseUrl}${src}`;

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

        const blob = await response.blob();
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
  }, [src]);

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
    <a href={imageUrl} target="_blank" rel="noopener noreferrer" className="image-message-link">
      <img src={imageUrl} alt="Photo" className="image-message-img" data-message-id={messageId} />
    </a>
  );
}

ImageMessage.propTypes = {
  src: PropTypes.string.isRequired,
  messageId: PropTypes.string
};
