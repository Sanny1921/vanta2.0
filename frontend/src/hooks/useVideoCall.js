import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Room, RoomEvent, Track, VideoPresets, VideoQuality } from 'livekit-client';

const API_URL = import.meta.env.VITE_API_URL || import.meta.env.VITE_SOCKET_URL || window.location.origin;

/**
 * Three data modes. Data saver is the default: small camera, low frame rate and
 * the lowest simulcast layer for everything we receive.
 */
export const VIDEO_MODES = {
  saver: {
    key: 'saver',
    label: 'Data saver',
    short: 'Saver',
    resolution: { width: 320, height: 180 },
    frameRate: 15,
    remoteQuality: VideoQuality.LOW,
    hint: 'Smallest video, lowest data'
  },
  standard: {
    key: 'standard',
    label: 'Standard',
    short: '360p',
    resolution: VideoPresets.h360.resolution,
    frameRate: 24,
    remoteQuality: VideoQuality.MEDIUM,
    hint: '360p video'
  },
  hd: {
    key: 'hd',
    label: 'HD',
    short: 'HD',
    resolution: VideoPresets.h720.resolution,
    frameRate: 30,
    remoteQuality: VideoQuality.HIGH,
    hint: '720p video, uses the most data'
  }
};

export const VIDEO_MODE_ORDER = ['saver', 'standard', 'hd'];

const captureOptions = (modeKey) => ({
  resolution: VIDEO_MODES[modeKey].resolution,
  frameRate: VIDEO_MODES[modeKey].frameRate
});

export default function useVideoCall({ roomId, roomUserId, displayName, showToast }) {
  const roomRef = useRef(null);
  const modeRef = useRef('saver');
  const camOnRef = useRef(false);
  const [status, setStatus] = useState('idle'); // idle | joining | joined
  const [error, setError] = useState(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [mode, setMode] = useState('saver');
  const [version, setVersion] = useState(0);

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    camOnRef.current = camOn;
  }, [camOn]);

  const applyRemoteQuality = useCallback((room, modeKey) => {
    if (!room) return;
    const quality = VIDEO_MODES[modeKey].remoteQuality;
    room.remoteParticipants.forEach((participant) => {
      const publication = participant.getTrackPublication(Track.Source.Camera);
      if (publication) publication.setVideoQuality(quality);
    });
  }, []);

  const bindRoomEvents = useCallback((room) => {
    const refresh = () => bump();
    room
      .on(RoomEvent.ParticipantConnected, refresh)
      .on(RoomEvent.ParticipantDisconnected, refresh)
      .on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === Track.Kind.Video) {
          const publication = track.publication;
          if (publication) publication.setVideoQuality(VIDEO_MODES[modeRef.current].remoteQuality);
        }
        refresh();
      })
      .on(RoomEvent.TrackUnsubscribed, refresh)
      .on(RoomEvent.TrackMuted, refresh)
      .on(RoomEvent.TrackUnmuted, refresh)
      .on(RoomEvent.LocalTrackPublished, refresh)
      .on(RoomEvent.LocalTrackUnpublished, refresh)
      .on(RoomEvent.ActiveSpeakersChanged, refresh)
      .on(RoomEvent.TrackStreamStateChanged, refresh)
      .on(RoomEvent.Disconnected, () => {
        roomRef.current = null;
        setStatus('idle');
        setCamOn(false);
        setMicOn(true);
        bump();
      });
  }, [bump]);

  const join = useCallback(async ({ withCamera = false } = {}) => {
    if (!roomId || !roomUserId || roomRef.current) return;
    setStatus('joining');
    setError(null);

    try {
      const response = await fetch(`${API_URL}/api/video/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-room-user-id': roomUserId
        },
        body: JSON.stringify({ roomId, displayName })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.token) {
        throw new Error(data.error || 'Could not start the video call.');
      }

      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: captureOptions(modeRef.current),
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        },
        publishDefaults: {
          simulcast: true,
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
          dtx: true,
          red: true
        }
      });

      roomRef.current = room;
      bindRoomEvents(room);

      await room.connect(data.url, data.token);

      await room.localParticipant.setMicrophoneEnabled(true);
      setMicOn(true);

      if (withCamera) {
        try {
          await room.localParticipant.setCameraEnabled(true, captureOptions(modeRef.current));
          setCamOn(true);
        } catch (cameraError) {
          console.warn('[VideoCall] Camera unavailable:', cameraError);
          setCamOn(false);
          if (showToast) showToast('Camera unavailable. You joined with audio only.', 'error');
        }
      }

      applyRemoteQuality(room, modeRef.current);
      setStatus('joined');
      bump();

      try {
        await room.startAudio();
      } catch (audioError) {
        console.warn('[VideoCall] Audio playback needs a tap:', audioError);
      }
    } catch (joinError) {
      console.error('[VideoCall] Join failed:', joinError);
      try {
        await roomRef.current?.disconnect();
      } catch {
        // already gone
      }
      roomRef.current = null;
      setStatus('idle');
      setError(joinError.message || 'Could not join the video call.');
      if (showToast) showToast(joinError.message || 'Could not join the video call.', 'error');
    }
  }, [applyRemoteQuality, bindRoomEvents, bump, displayName, roomId, roomUserId, showToast]);

  const leave = useCallback(async () => {
    const room = roomRef.current;
    roomRef.current = null;
    if (room) {
      try {
        await room.disconnect();
      } catch (leaveError) {
        console.warn('[VideoCall] Disconnect error:', leaveError);
      }
    }
    setStatus('idle');
    setMicOn(true);
    setCamOn(false);
    bump();
  }, [bump]);

  const toggleMic = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !room.localParticipant.isMicrophoneEnabled;
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      setMicOn(next);
    } catch (micError) {
      console.warn('[VideoCall] Microphone toggle failed:', micError);
      if (showToast) showToast('Microphone unavailable.', 'error');
    }
  }, [showToast]);

  const toggleCamera = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !room.localParticipant.isCameraEnabled;
    try {
      if (next) {
        await room.localParticipant.setCameraEnabled(true, captureOptions(modeRef.current));
      } else {
        await room.localParticipant.setCameraEnabled(false);
      }
      setCamOn(next);
    } catch (cameraError) {
      console.warn('[VideoCall] Camera toggle failed:', cameraError);
      setCamOn(false);
      if (showToast) showToast('Camera unavailable on this device.', 'error');
    }
  }, [showToast]);

  const changeMode = useCallback(async (nextMode) => {
    if (!VIDEO_MODES[nextMode]) return;
    modeRef.current = nextMode;
    setMode(nextMode);

    const room = roomRef.current;
    if (!room) return;

    applyRemoteQuality(room, nextMode);

    if (room.localParticipant.isCameraEnabled) {
      try {
        await room.localParticipant.setCameraEnabled(false);
        await room.localParticipant.setCameraEnabled(true, captureOptions(nextMode));
      } catch (modeError) {
        console.warn('[VideoCall] Could not change video quality:', modeError);
      }
    }
  }, [applyRemoteQuality]);

  // Always disconnect when the room page goes away
  useEffect(() => {
    return () => {
      const room = roomRef.current;
      roomRef.current = null;
      if (room) room.disconnect().catch(() => {});
    };
  }, []);

  const participants = useMemo(() => {
    const room = roomRef.current;
    if (!room) return [];
    const all = [room.localParticipant, ...Array.from(room.remoteParticipants.values())];
    return all.map((participant) => {
      const cameraPublication = participant.getTrackPublication(Track.Source.Camera) || null;
      return {
        identity: participant.identity,
        name: participant.name || participant.identity,
        isLocal: participant === room.localParticipant,
        micOn: participant.isMicrophoneEnabled,
        camOn: participant.isCameraEnabled,
        speaking: participant.isSpeaking,
        cameraPublication,
        participant
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  return {
    status,
    error,
    participants,
    micOn,
    camOn,
    mode,
    join,
    leave,
    toggleMic,
    toggleCamera,
    changeMode
  };
}
