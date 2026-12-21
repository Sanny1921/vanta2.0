import React, { useState, useEffect, useRef } from 'react';
import InviteShare from '../components/InviteShare';
import { useNavigate, useParams } from 'react-router-dom';
import { useRoom } from '../context/RoomContext';
import { useUI } from '../context/UIContext';
import { normalizeErrorCode } from '../utils/errors';
import socketService from '../services/socketService';
import { getAppUrl } from '../config/constants';
import e2ee from '../services/e2ee';
import { recallRoomSession } from '../services/roomSession';
import ThemeSwitcher from '../components/ThemeSwitcher';
import { IconX, IconMore, IconClock } from '../components/icons';
import '../css/Home.css';
import '../css/redesign.css';
import '../css/redesign-room.css';
import { diagLog, diagError } from '../utils/diag';

const DIAG_PREFIX = '[Diag][Home]';
const API_BASE = (import.meta.env.VITE_API_URL || import.meta.env.VITE_SOCKET_URL || '').replace(/\/+$/, '');

function LiveConversationDemo() {
  const [step, setStep] = useState(0);
  const messagesContainerRef = useRef(null);

  const steps = [
    { id: 0, delay: 1000 },  // Room Created
    { id: 1, delay: 1000 },  // Alex Joined
    { id: 2, delay: 1200 },  // Alex Message
    { id: 3, delay: 1000 },  // Sam Joined
    { id: 4, delay: 1200 },  // Sam Message
    { id: 5, delay: 1000 },  // Rahul Joined
    { id: 6, delay: 1200 },  // Rahul Message
    { id: 7, delay: 1000 },  // Alex Reply
    { id: 8, delay: 1000 },  // Sam Reply
    { id: 9, delay: 1200 },  // Rahul Reply
    { id: 10, delay: 2000 }, // Conversation Finished
    { id: 11, delay: 2000 }, // Room Expired
    { id: 12, delay: 1500 }, // Messages Fade
    { id: 13, delay: 2000 }, // Room Removed (messages fade)
  ];

  useEffect(() => {
    const currentStepConfig = steps[step];
    const timer = setTimeout(() => {
      setStep((prev) => (prev + 1) % steps.length);
    }, currentStepConfig ? currentStepConfig.delay : 1000);

    return () => clearTimeout(timer);
  }, [step]);

  useEffect(() => {
    if (messagesContainerRef.current) {
      if (step === 0) {
        messagesContainerRef.current.scrollTop = 0;
      } else {
        messagesContainerRef.current.scrollTo({
          top: messagesContainerRef.current.scrollHeight,
          behavior: 'smooth'
        });
      }
    }
  }, [step]);

  const showRoomCreated = step >= 0;
  const showAlexJoin = step >= 1;
  const showAlexMsg = step >= 2;
  const showSamJoin = step >= 3;
  const showSamMsg = step >= 4;
  const showRahulJoin = step >= 5;
  const showRahulMsg = step >= 6;
  const showAlexMsg2 = step >= 7;
  const showSamMsg2 = step >= 8;
  const showRahulMsg2 = step >= 9;
  const showFinished = step >= 10;
  const showExpired = step >= 11;
  const isFading = step >= 12;
  const showRemoved = step >= 13;

  return (
    <div className="chat-preview-card">
      {/* Replicated RoomHeader layout */}
      <div className="room-header preview-header" style={{ height: '52px', padding: '0 16px', borderBottom: '1px solid var(--vanta-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--vanta-surface)' }}>
        <div className="room-header-left">
          <span className="room-title" style={{ fontSize: '14px', letterSpacing: '2px', textTransform: 'uppercase', fontWeight: '800' }}>VANTA</span>
        </div>
        <div className="room-header-controls" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <div className="voice-btn-wrapper">
            <button className="btn-voice-call" disabled title="Voice call" style={{ cursor: 'default', padding: '4px' }}>
              <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15.05 5A5 5 0 0 1 19 8.95M15.05 1A9 9 0 0 1 23 8.94m-1 7.98v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
            </button>
          </div>
          <div className="room-header-right">
            <button className="btn-menu-trigger" disabled aria-label="Room options" style={{ cursor: 'default', padding: '2px 4px' }}><IconMore /></button>
          </div>
        </div>
      </div>
      
      <div ref={messagesContainerRef} className={`preview-messages ${isFading ? 'fading' : ''}`}>
        {showRoomCreated && (
          <div className="system-message-row" style={{ display: 'flex', justifyContent: 'center', width: '100%', margin: '4px 0' }}>
            <div className="system-message-content" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: 'var(--vanta-surface)', border: '1px solid var(--vanta-border)', borderRadius: '20px', padding: '4px 12px', fontSize: '10px', color: 'var(--vanta-text-secondary)' }}>
              <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M12 5v14M5 12h14" /></svg>
              <span className="system-text" style={{ fontWeight: '500' }}>Room created</span>
            </div>
          </div>
        )}
        {showAlexJoin && (
          <div className="system-message-row" style={{ display: 'flex', justifyContent: 'center', width: '100%', margin: '4px 0' }}>
            <div className="system-message-content" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: 'var(--vanta-surface)', border: '1px solid var(--vanta-border)', borderRadius: '20px', padding: '4px 12px', fontSize: '10px', color: 'var(--vanta-text-secondary)' }}>
              <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><polyline points="17 11 19 13 23 9" /></svg>
              <span className="system-text" style={{ fontWeight: '500' }}>Alex joined</span>
            </div>
          </div>
        )}
        {showAlexMsg && (
          <div className="message-row" style={{ display: 'flex', gap: '10px', width: '100%', alignItems: 'flex-start', marginBottom: '4px' }}>
            <div className="message-avatar" style={{ width: '28px', height: '28px', minWidth: '28px', borderRadius: '50%', backgroundColor: 'rgba(var(--vanta-accent-rgb), 0.12)', color: 'var(--vanta-accent)', border: '1px solid rgba(var(--vanta-accent-rgb), 0.28)', fontWeight: '700', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>A</div>
            <div className="message-body" style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
              <div className="message-header-info" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="message-sender-name" style={{ fontSize: '11.5px', fontWeight: '600', color: 'var(--vanta-accent)' }}>Alex</span>
                <span className="message-timestamp" style={{ fontSize: '9px', color: 'var(--vanta-text-muted)' }}>10:00 PM</span>
              </div>
              <div className="message-text-content" style={{ fontSize: '12px', color: 'var(--vanta-text-primary)', lineHeight: '1.4', wordBreak: 'break-word' }}>
                Need everyone online in 5 minutes.
              </div>
            </div>
          </div>
        )}
        {showSamJoin && (
          <div className="system-message-row" style={{ display: 'flex', justifyContent: 'center', width: '100%', margin: '4px 0' }}>
            <div className="system-message-content" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: 'var(--vanta-surface)', border: '1px solid var(--vanta-border)', borderRadius: '20px', padding: '4px 12px', fontSize: '10px', color: 'var(--vanta-text-secondary)' }}>
              <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><polyline points="17 11 19 13 23 9" /></svg>
              <span className="system-text" style={{ fontWeight: '500' }}>Sam joined</span>
            </div>
          </div>
        )}
        {showSamMsg && (
          <div className="message-row own" style={{ display: 'flex', gap: '10px', width: '100%', alignItems: 'flex-start', marginBottom: '4px' }}>
            <div className="message-avatar" style={{ width: '28px', height: '28px', minWidth: '28px', borderRadius: '50%', backgroundColor: 'rgba(255, 255, 255, 0.05)', color: 'var(--vanta-text-primary)', border: '1px solid var(--vanta-border)', fontWeight: '700', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>S</div>
            <div className="message-body" style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
              <div className="message-header-info" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="message-sender-name" style={{ fontSize: '11.5px', fontWeight: '600', color: 'var(--vanta-accent)' }}>Sam</span>
                <span className="message-timestamp" style={{ fontSize: '9px', color: 'var(--vanta-text-muted)' }}>10:01 PM</span>
              </div>
              <div className="message-text-content" style={{ fontSize: '12px', color: 'var(--vanta-text-primary)', lineHeight: '1.4', wordBreak: 'break-word' }}>
                Joining now.
              </div>
            </div>
          </div>
        )}
        {showRahulJoin && (
          <div className="system-message-row" style={{ display: 'flex', justifyContent: 'center', width: '100%', margin: '4px 0' }}>
            <div className="system-message-content" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: 'var(--vanta-surface)', border: '1px solid var(--vanta-border)', borderRadius: '20px', padding: '4px 12px', fontSize: '10px', color: 'var(--vanta-text-secondary)' }}>
              <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><polyline points="17 11 19 13 23 9" /></svg>
              <span className="system-text" style={{ fontWeight: '500' }}>Rahul joined</span>
            </div>
          </div>
        )}
        {showRahulMsg && (
          <div className="message-row" style={{ display: 'flex', gap: '10px', width: '100%', alignItems: 'flex-start', marginBottom: '4px' }}>
            <div className="message-avatar" style={{ width: '28px', height: '28px', minWidth: '28px', borderRadius: '50%', backgroundColor: 'rgba(var(--vanta-accent-rgb), 0.12)', color: 'var(--vanta-accent)', border: '1px solid rgba(var(--vanta-accent-rgb), 0.28)', fontWeight: '700', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>R</div>
            <div className="message-body" style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
              <div className="message-header-info" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="message-sender-name" style={{ fontSize: '11.5px', fontWeight: '600', color: 'var(--vanta-accent)' }}>Rahul</span>
                <span className="message-timestamp" style={{ fontSize: '9px', color: 'var(--vanta-text-muted)' }}>10:01 PM</span>
              </div>
              <div className="message-text-content" style={{ fontSize: '12px', color: 'var(--vanta-text-primary)', lineHeight: '1.4', wordBreak: 'break-word' }}>
                On my way.
              </div>
            </div>
          </div>
        )}
        {showAlexMsg2 && (
          <div className="message-row" style={{ display: 'flex', gap: '10px', width: '100%', alignItems: 'flex-start', marginBottom: '4px' }}>
            <div className="message-avatar" style={{ width: '28px', height: '28px', minWidth: '28px', borderRadius: '50%', backgroundColor: 'rgba(var(--vanta-accent-rgb), 0.12)', color: 'var(--vanta-accent)', border: '1px solid rgba(var(--vanta-accent-rgb), 0.28)', fontWeight: '700', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>A</div>
            <div className="message-body" style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
              <div className="message-header-info" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="message-sender-name" style={{ fontSize: '11.5px', fontWeight: '600', color: 'var(--vanta-accent)' }}>Alex</span>
                <span className="message-timestamp" style={{ fontSize: '9px', color: 'var(--vanta-text-muted)' }}>10:02 PM</span>
              </div>
              <div className="message-text-content" style={{ fontSize: '12px', color: 'var(--vanta-text-primary)', lineHeight: '1.4', wordBreak: 'break-word' }}>
                Perfect.
              </div>
            </div>
          </div>
        )}
        {showSamMsg2 && (
          <div className="message-row own" style={{ display: 'flex', gap: '10px', width: '100%', alignItems: 'flex-start', marginBottom: '4px' }}>
            <div className="message-avatar" style={{ width: '28px', height: '28px', minWidth: '28px', borderRadius: '50%', backgroundColor: 'rgba(255, 255, 255, 0.05)', color: 'var(--vanta-text-primary)', border: '1px solid var(--vanta-border)', fontWeight: '700', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>S</div>
            <div className="message-body" style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
              <div className="message-header-info" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="message-sender-name" style={{ fontSize: '11.5px', fontWeight: '600', color: 'var(--vanta-accent)' }}>Sam</span>
                <span className="message-timestamp" style={{ fontSize: '9px', color: 'var(--vanta-text-muted)' }}>10:02 PM</span>
              </div>
              <div className="message-text-content" style={{ fontSize: '12px', color: 'var(--vanta-text-primary)', lineHeight: '1.4', wordBreak: 'break-word' }}>
                Let's start.
              </div>
            </div>
          </div>
        )}
        {showRahulMsg2 && (
          <div className="message-row" style={{ display: 'flex', gap: '10px', width: '100%', alignItems: 'flex-start', marginBottom: '4px' }}>
            <div className="message-avatar" style={{ width: '28px', height: '28px', minWidth: '28px', borderRadius: '50%', backgroundColor: 'rgba(var(--vanta-accent-rgb), 0.12)', color: 'var(--vanta-accent)', border: '1px solid rgba(var(--vanta-accent-rgb), 0.28)', fontWeight: '700', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>R</div>
            <div className="message-body" style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
              <div className="message-header-info" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="message-sender-name" style={{ fontSize: '11.5px', fontWeight: '600', color: 'var(--vanta-accent)' }}>Rahul</span>
                <span className="message-timestamp" style={{ fontSize: '9px', color: 'var(--vanta-text-muted)' }}>10:03 PM</span>
              </div>
              <div className="message-text-content" style={{ fontSize: '12px', color: 'var(--vanta-text-primary)', lineHeight: '1.4', wordBreak: 'break-word' }}>
                Ready.
              </div>
            </div>
          </div>
        )}
        {showFinished && (
          <div className="system-message-row" style={{ display: 'flex', justifyContent: 'center', width: '100%', margin: '4px 0' }}>
            <div className="system-message-content" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: 'var(--vanta-surface)', border: '1px solid var(--vanta-border)', borderRadius: '20px', padding: '4px 12px', fontSize: '10px', color: 'var(--vanta-text-secondary)' }}>
              <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
              <span className="system-text" style={{ fontWeight: '500' }}>Conversation finished</span>
            </div>
          </div>
        )}
        {showExpired && (
          <div className="system-message-row" style={{ display: 'flex', justifyContent: 'center', width: '100%', margin: '4px 0' }}>
            <div className="system-message-content warning-sys-msg" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '20px', padding: '4px 12px', fontSize: '10px', color: '#f87171' }}>
              <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
              <span className="system-text" style={{ fontWeight: '500' }}>Room expired</span>
            </div>
          </div>
        )}

        {showRemoved && (
          <div className="preview-expired-overlay" style={{ background: 'rgba(18, 16, 26, 0.85)' }}>
            <div className="room-deleted-message" style={{ padding: '16px 24px', fontSize: '13px', borderRadius: '10px' }}>
              Room has been deleted. Redirecting to home...
            </div>
          </div>
        )}
      </div>
      <div className="preview-composer" style={{ padding: '10px 16px', gap: '8px', background: 'var(--vanta-surface)', borderTop: '1px solid var(--vanta-border)', boxSizing: 'border-box' }}>
        <button className="preview-btn-attachment" disabled aria-label="Attachment" style={{ height: '32px', width: '32px', minWidth: '32px', borderRadius: '6px', background: 'none', border: '1px solid var(--vanta-border)', color: 'var(--vanta-text-muted)' }}>
          <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>
        </button>
        <input type="text" className="composer-input" placeholder="Type a message..." disabled style={{ height: '32px', borderRadius: '6px', background: 'var(--vanta-input)', border: '1px solid var(--vanta-border)', padding: '6px 10px', fontSize: '12px', minWidth: '0', flex: '1', color: 'var(--vanta-text-primary)' }} />
        <button className="preview-btn-emoji" disabled aria-label="Emoji" style={{ height: '32px', width: '32px', minWidth: '32px', borderRadius: '6px', background: 'none', border: '1px solid var(--vanta-border)', color: 'var(--vanta-text-muted)' }}>
          <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><line x1="9" y1="9" x2="9.01" y2="9" /><line x1="15" y1="9" x2="15.01" y2="9" /></svg>
        </button>
        <button className="btn-composer-send" disabled aria-label="Send message" style={{ height: '32px', width: '32px', minWidth: '32px', borderRadius: '6px', backgroundColor: 'var(--vanta-accent)', color: '#ffffff', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
        </button>
      </div>
    </div>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const { roomId } = useParams();
  const { createRoom, joinRoom, setError, error } = useRoom();
  const { showToast } = useUI();
  const [loading, setLoading] = useState(false);
  // True while we are waiting on a server that was not connected when the person submitted.
  const [wakingServer, setWakingServer] = useState(false);
  const [createdRoomData, setCreatedRoomData] = useState(null);
  const [showPassword, setShowPassword] = useState(false);

  // Modal control states
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
  // What an invite link points at: checking | ok | expired | unknown (lookup unavailable)
  const [joinLookup, setJoinLookup] = useState({ status: 'idle', roomName: '' });
  const [activeFaqIndex, setActiveFaqIndex] = useState(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Scroll reveal for landing sections (visual only). Elements stay visible if this does not run.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const els = document.querySelectorAll('.landing-page .section-label, .landing-page .section-title-new, .landing-page .how-step-card, .landing-page .feature-card, .landing-page .usecase-card, .landing-page .trust-item, .landing-page .comparison-table-wrapper, .landing-page .faq-list, .landing-page .final-cta-card');
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.dataset.rv = 'in'; io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    els.forEach((el, i) => { el.dataset.rv = 'pre'; el.style.setProperty('--rv-d', `${(i % 4) * 70}ms`); io.observe(el); });
    return () => io.disconnect();
  }, []);
  const mobileMenuRef = useRef(null);
  const triggerRef = useRef(null);

  // Close menu on click outside and escape key
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(event.target) &&
        triggerRef.current &&
        !triggerRef.current.contains(event.target)
      ) {
        setIsMobileMenuOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsMobileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Create room form
  const [createForm, setCreateForm] = useState({
    hostDisplayName: '',
    roomName: '',
    memberLimit: '5',
    autoDeleteMinutes: '5',
    roomLifespanMinutes: '30',
    password: ''
  });

  // Join room form
  const [joinForm, setJoinForm] = useState({
    roomId: '',
    displayName: ''
  });

  // Initialize socket
  useEffect(() => {
    socketService.connect();
  }, []);

  // An invite link is checked before anything is shown: a dead room never opens a join form
  useEffect(() => {
    if (!roomId) {
      setJoinLookup({ status: 'idle', roomName: '' });
      return undefined;
    }

    const code = roomId.toUpperCase();
    // A room without a password carries its key in the link's fragment. Read it first, so the
    // room opens readable instead of showing ciphertext.
    e2ee.adoptLinkKey(code);
    e2ee.adoptLinkSalt(code);
    let cancelled = false;
    setJoinForm((prev) => ({ ...prev, roomId: code }));
    setJoinLookup({ status: 'checking', roomName: '' });

    fetch(`${API_BASE}/api/rooms/${code}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`lookup ${res.status}`))))
      .then((data) => {
        if (cancelled) return;
        if (data && data.found && data.active) {
          setJoinLookup({ status: 'ok', roomName: data.roomName || '' });
          setIsJoinModalOpen(true);
        } else if (data && (data.found === false || data.active === false)) {
          setJoinLookup({ status: 'expired', roomName: data.roomName || '' });
          setIsJoinModalOpen(false);
        } else {
          setJoinLookup({ status: 'unknown', roomName: '' });
          setIsJoinModalOpen(true);
        }
      })
      .catch(() => {
        if (cancelled) return;
        // No lookup endpoint (older backend): fall back to the plain join form
        setJoinLookup({ status: 'unknown', roomName: '' });
        setIsJoinModalOpen(true);
      });

    return () => { cancelled = true; };
  }, [roomId]);

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    diagLog(`${DIAG_PREFIX} Create button click`, {
      form: {
        ...createForm,
        password: createForm.password ? '[present]' : null
      },
      socketConnected: socketService.socket?.connected || false,
      socketId: socketService.socket?.id || null
    });
    setLoading(true);
    setError(null);

    try {
      diagLog(`${DIAG_PREFIX} Create request start`);
      setWakingServer(!socketService.isConnected);

      // A password room is end-to-end encrypted: the room key is derived from the passcode here
      // and only a separate verifier is sent. A room without a password stays open, exactly as
      // Vanta has always worked, and its messages are not encrypted.
      const passcode = (createForm.password || '').trim();
      const encrypted = e2ee.isSupported() && !!passcode;
      let verifier = passcode || null;
      let keySalt = null;
      let roomKey = null;
      if (encrypted) {
        keySalt = e2ee.newKeySalt();
        verifier = await e2ee.deriveVerifier(passcode, keySalt);
        roomKey = await e2ee.deriveRoomKey(passcode, keySalt);
      }

      const response = await createRoom({
        hostDisplayName: createForm.hostDisplayName,
        roomName: createForm.roomName.trim() || null,
        autoDeleteMinutes: parseInt(createForm.autoDeleteMinutes),
        roomLifespanMinutes: parseInt(createForm.roomLifespanMinutes),
        memberLimit: parseInt(createForm.memberLimit) || 5,
        password: verifier,
        keySalt,
        e2ee: encrypted
      });

      if (roomKey) e2ee.setRoomKey(response.roomId, roomKey, 'pass');
      if (keySalt) e2ee.rememberKeySalt(response.roomId, keySalt);
      diagLog(`${DIAG_PREFIX} Create request success`, response);

      // Close create modal and show details screen
      setIsCreateModalOpen(false);

      const appUrl = getAppUrl();
      // For a room without a password this is where the key travels.
      const resolvedRoomUrl = e2ee.inviteUrl(appUrl, response.roomId);

      setCreatedRoomData({
        roomId: response.roomId,
        roomUrl: resolvedRoomUrl,
        password: createForm.password || null,
        settings: response.settings
      });
      showToast('Room created successfully!', 'success');
    } catch (err) {
      diagError(`${DIAG_PREFIX} Create request failure`, err);
      console.error('Failed to create room:', err);
      showToast(typeof err === 'string' ? err : 'Failed to create room', 'error');
    } finally {
      setLoading(false);
      setWakingServer(false);
    }
  };

  const handleJoinSubmit = async (e) => {
    e.preventDefault();
    diagLog(`${DIAG_PREFIX} Join button click`, {
      form: joinForm,
      socketConnected: socketService.socket?.connected || false,
      socketId: socketService.socket?.id || null
    });
    setLoading(true);
    setError(null);
    // Read the connection state once, here: the catch needs the same value, and reading state
    // inside the catch would still see the value from the previous render.
    const waking = !socketService.isConnected;
    setWakingServer(waking);

    try {
      diagLog(`${DIAG_PREFIX} Join request start`);
      const code = joinForm.roomId.toUpperCase();
      const typedName = joinForm.displayName.trim();
      const cachedRoomId = sessionStorage.getItem('vanta_room_id');
      const cachedUserId = sessionStorage.getItem('vanta_room_user_id');
      const cachedName = sessionStorage.getItem('vanta_display_name') || '';
      const remembered = recallRoomSession(code);
      // Joining a room this tab or this device already belongs to must restore the member,
      // not mint a second one. Only when the name matches what was used before.
      const sameTabMember = cachedRoomId === code && cachedUserId
        && cachedName.toLowerCase() === typedName.toLowerCase();
      const sameDeviceMember = remembered
        && remembered.displayName.toLowerCase() === typedName.toLowerCase();
      const restoreUserId = sameTabMember ? cachedUserId : (sameDeviceMember ? remembered.roomUserId : null);

      const response = await joinRoom({
        roomId: code,
        displayName: joinForm.displayName,
        roomUserId: restoreUserId,
        hostAccessToken: cachedRoomId === code
          ? sessionStorage.getItem('vanta_host_access_token')
          : null
      });
      diagLog(`${DIAG_PREFIX} Join request success`, response);

      // Close modal on successful transition
      setIsJoinModalOpen(false);

      if (response.requiresPassword) {
        // Navigate to password screen
        navigate(`/join/${joinForm.roomId.toUpperCase()}/password`, {
          state: { displayName: joinForm.displayName }
        });
      } else {
        // Navigate to room
        navigate(`/room/${joinForm.roomId.toUpperCase()}`);
      }
    } catch (err) {
      diagError(`${DIAG_PREFIX} Join request failure`, err);
      console.error('Failed to join room:', err);
      const code = normalizeErrorCode(err);
      let errMsg = 'Failed to join room';
      if (code === 'ROOM_NOT_FOUND') {
        errMsg = waking
          ? 'This room no longer exists - the server restarted while you were joining. Ask for a new link, or create a room.'
          : 'Invalid room code';
      }
      else if (code === 'ROOM_EXPIRED') errMsg = 'Room has expired';
      else if (code === 'SERVER_WAKING' || code === 'NO_RESPONSE') errMsg = 'The server did not answer in time. Wait a few seconds and try again.';
      else if (code === 'ROOM_FULL') errMsg = 'Room is full';
      else if (code === 'INVALID_DISPLAY_NAME') errMsg = 'Please enter a display name';
      else if (code === 'INVALID_DATA') errMsg = 'Please fill in all fields';
      else if (code) errMsg = code.replace(/_/g, ' ').toLowerCase();
      showToast(errMsg, 'error');
    } finally {
      setLoading(false);
      setWakingServer(false);
    }
  };

  const handleShare = async () => {
    if (createdRoomData) {
      if (navigator.share) {
        try {
          await navigator.share({
            title: 'Join Vanta Room',
            text: `Join my secure temporary chat room on Vanta. Room ID: ${createdRoomData.roomId}`,
            url: createdRoomData.roomUrl
          });
        } catch (err) {
          console.error('Error sharing:', err);
        }
      } else {
        navigator.clipboard.writeText(createdRoomData.roomUrl);
        showToast('Invite Link copied to clipboard!', 'success');
      }
    }
  };

  const closeModals = () => {
    setIsCreateModalOpen(false);
    setIsJoinModalOpen(false);
    setError(null);
  };

  const closeExpiredRoom = () => {
    setJoinLookup({ status: 'idle', roomName: '' });
    setError(null);
    navigate('/');
  };

  const toggleFaq = (index) => {
    setActiveFaqIndex(activeFaqIndex === index ? null : index);
  };

  const faqItems = [
    {
      question: "Do I need an account?",
      answer: "No. Vanta does not require accounts. Create a room, share the link, and start talking. Think of Vanta as a temporary meeting point on the internet."
    },
    {
      question: "What happens when a room expires?",
      answer: "Once the lifespan of a room expires, it is permanently deleted from our server. All connected users are disconnected, and all chat history is immediately wiped from memory."
    },
    {
      question: "Are messages permanent?",
      answer: "No. Messages automatically self-destruct after the room's message retention timer (e.g. 5 minutes) expires. They are stored only in volatile memory on the server and are never persisted to any database."
    },
    {
      question: "Can I choose how long messages and rooms last?",
      answer: "Yes, everything is free. When creating a room you choose the member limit (up to 100), how long messages stay (1, 5 or 15 minutes, or until the room ends) and how long the room lasts (15 minutes up to 12 hours)."
    },
    {
      question: "Can I password protect a room?",
      answer: "Yes. When creating a room, you can set an optional password. Anyone who tries to join your room via ID or invite link will be prompted to verify the password before being granted entry."
    }
  ];

  if (createdRoomData) {
    return (
      <div className="home-container">
        <header className="home-header">
          <h1>Vanta</h1>
          <p className="tagline">Your room is ready.</p>
        </header>

        <div className="room-created-success-card">
          <h2>Room Created</h2>

          <div className="waiting-participants-badge">
            <span className="pulse-dot"></span>
            Waiting for participants
          </div>
          <p className="waiting-guidance">Share the invite link to begin the conversation.</p>

          <div className="info-item" style={{ textAlign: 'left' }}>
            <span className="info-label">Room ID</span>
            <div className="info-value-group">
              <span className="info-value highlight">{createdRoomData.roomId}</span>
              <button
                type="button"
                className="btn-copy-small"
                onClick={() => {
                  navigator.clipboard.writeText(createdRoomData.roomId);
                  showToast('Room ID copied to clipboard!', 'success');
                }}
              >
                Copy
              </button>
            </div>
          </div>

          <div className="info-item" style={{ textAlign: 'left' }}>
            <span className="info-label">Invite Link</span>
            <div className="info-value-group">
              <span className="info-value truncate">{createdRoomData.roomUrl}</span>
              <button
                type="button"
                className="btn-copy-small"
                onClick={() => {
                  navigator.clipboard.writeText(createdRoomData.roomUrl);
                  showToast('Invite Link copied to clipboard!', 'success');
                }}
              >
                Copy
              </button>
            </div>
          </div>

          {createdRoomData.password && (
            <div className="info-item" style={{ textAlign: 'left' }}>
              <span className="info-label">Password</span>
              <div className="info-value-group">
                <span className="info-value">
                  {showPassword ? createdRoomData.password : '••••••••'}
                </span>
                <button
                  type="button"
                  className="btn-eye-small"
                  onClick={() => setShowPassword(!showPassword)}
                  title={showPassword ? "Hide password" : "Show password"}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  {showPassword ? (
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                  )}
                </button>
              </div>
            </div>
          )}

          <InviteShare url={createdRoomData.roomUrl} roomName={createdRoomData.settings.roomName} />

          <div className="info-grid">
            <div className="info-grid-item">
              <span className="info-label">Lifespan</span>
              <span className="info-value">{createdRoomData.settings.roomLifespanMinutes} mins</span>
            </div>
            <div className="info-grid-item">
              <span className="info-label">Retention</span>
              <span className="info-value">{createdRoomData.settings.autoDeleteMinutes === 0 ? 'Until room ends' : `${createdRoomData.settings.autoDeleteMinutes} mins`}</span>
            </div>
            <div className="info-grid-item">
              <span className="info-label">Max Users</span>
              <span className="info-value">{createdRoomData.settings.maxUsers}</span>
            </div>
            <div className="info-grid-item">
              <span className="info-label">Encryption</span>
              <span className="info-value">{createdRoomData.password ? 'End-to-end' : 'Off (open room)'}</span>
            </div>
          </div>

          <div className="button-group created-btn-group">
            <button
              type="button"
              className="btn-primary"
              onClick={() => navigate(`/room/${createdRoomData.roomId}`)}
            >
              Enter Room
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                navigator.clipboard.writeText(createdRoomData.roomUrl);
                showToast('Invite Link copied to clipboard!', 'success');
              }}
            >
              Share Link
            </button>
          </div>
        </div>

        <footer className="home-footer">
          <p>© Vanta</p>
        </footer>
      </div>
    );
  }

  return (
    <div className="landing-page">
      {/* NAVBAR */}
      <nav className="vanta-navbar">
        <div className="navbar-logo">
          <img className="logo-mark" src="/icons/vanta.svg" alt="" width="22" height="22" /> VANTA
        </div>

        {/* Desktop links */}
        <div className="navbar-links desktop-only">
          <a href="#home">Home</a>
          <a href="#how-it-works">How It Works</a>
          <a href="#why-vanta">Why Vanta</a>
          <a href="#faq">FAQ</a>
        </div>

        {/* Desktop actions */}
        <div className="navbar-actions desktop-only">
          <ThemeSwitcher />
          <button className="btn-navbar-secondary" onClick={() => setIsJoinModalOpen(true)}>
            Join Room
          </button>
          <button className="btn-navbar-primary" onClick={() => setIsCreateModalOpen(true)}>
            Create Room
          </button>
        </div>

        {/* Mobile menu trigger */}
        <button
          ref={triggerRef}
          className="mobile-menu-trigger"
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          aria-label="Toggle menu"
          aria-expanded={isMobileMenuOpen}
        >
          {isMobileMenuOpen ? (
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
          )}
        </button>

        {/* Mobile compact floating dropdown menu */}
        {isMobileMenuOpen && (
          <div className="vanta-mobile-dropdown" ref={mobileMenuRef}>
            <div className="dropdown-links">
              <a href="#home" onClick={() => setIsMobileMenuOpen(false)}>Home</a>
              <a href="#how-it-works" onClick={() => setIsMobileMenuOpen(false)}>How It Works</a>
              <a href="#why-vanta" onClick={() => setIsMobileMenuOpen(false)}>Why Vanta</a>
              <a href="#faq" onClick={() => setIsMobileMenuOpen(false)}>FAQ</a>
            </div>
            <div className="dropdown-divider"></div>
            <div className="dropdown-actions">
              <div className="mobile-theme-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', padding: '0 4px' }}>
                <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--vanta-text-secondary)', letterSpacing: '0.5px' }}>THEME</span>
                <ThemeSwitcher />
              </div>
              <button
                className="btn-dropdown-secondary"
                onClick={() => {
                  setIsJoinModalOpen(true);
                  setIsMobileMenuOpen(false);
                }}
              >
                Join Room
              </button>
              <button
                className="btn-dropdown-primary"
                onClick={() => {
                  setIsCreateModalOpen(true);
                  setIsMobileMenuOpen(false);
                }}
              >
                Create Room
              </button>
            </div>
          </div>
        )}
      </nav>

      {/* HERO SECTION */}
      <header id="home" className="hero-section">
        <div className="hero-container-inner">
          <div className="hero-left">
            <span className="hero-badge">No account. No history. Just the conversation.</span>
            <h1 className="hero-title">Create.<br />Share.<br />Talk.<br /><span className="grad">Disappear.</span></h1>
            <p className="hero-description">
              Built for conversations, not archives.
            </p>
            <div className="hero-buttons">
              <button className="btn-hero-primary" onClick={() => setIsCreateModalOpen(true)}>
                Create Room
              </button>
              <button className="btn-hero-secondary" onClick={() => setIsJoinModalOpen(true)}>
                Join Room
              </button>
            </div>
            <p className="hero-supporting-text">
              We store nothing permanently. Rooms automatically expire.
            </p>
          </div>

          <div className="hero-right">
            <LiveConversationDemo />
          </div>
        </div>
      </header>

      {/* TRUST STRIP */}
      <section className="trust-strip" aria-label="Why people use Vanta">
        <div className="trust-item"><span className="trust-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg></span><div><strong>No sign-up</strong><span>Open a link and talk</span></div></div>
        <div className="trust-item"><span className="trust-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span><div><strong>Nothing stored</strong><span>Kept in memory, not a database</span></div></div>
        <div className="trust-item"><span className="trust-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/></svg></span><div><strong>Rooms expire</strong><span>Gone when the timer ends</span></div></div>
        <div className="trust-item"><span className="trust-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18h2"/></svg></span><div><strong>Any device</strong><span>Phone or laptop, no app</span></div></div>
      </section>

      {/* SECTION 3 — HOW IT WORKS */}
      <section id="how-it-works" className="section how-it-works-section">
        <span className="section-label">HOW IT WORKS</span>
        <h2 className="section-title-new">How Vanta Works</h2>

        <div className="how-it-works-grid">
          <div className="how-step-card">
            <div className="how-step-number">Step 01</div>
            <h3>Create Room</h3>
            <p>Configure room settings and generate an invite link.</p>
          </div>
          <div className="how-step-card">
            <div className="how-step-number">Step 02</div>
            <h3>Share Link</h3>
            <p>Invite participants instantly.</p>
          </div>
          <div className="how-step-card">
            <div className="how-step-number">Step 03</div>
            <h3>Talk Freely</h3>
            <p>Communicate without creating accounts.</p>
          </div>
          <div className="how-step-card">
            <div className="how-step-number">Step 04</div>
            <h3>Room Disappears</h3>
            <p>The room automatically expires after the conversation ends.</p>
          </div>
        </div>
      </section>

      {/* SECTION 4 — WHY VANTA */}
      {/* FEATURES */}
      <section id="features" className="section features-section">
        <span className="section-label">WHAT YOU GET</span>
        <h2 className="section-title-new">Everything a quick conversation needs.</h2>
        <div className="features-grid">
          <div className="feature-card"><span className="feature-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg></span><h3>No accounts</h3><p>Pick a display name and you are in. No email, no password, no profile.</p></div>
          <div className="feature-card"><span className="feature-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg></span><h3>Invite link or Room ID</h3><p>Share one link, or just the Room ID. People join from any browser.</p></div>
          <div className="feature-card"><span className="feature-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/></svg></span><h3>Optional password</h3><p>Lock a room with a password. Only people who know it get in.</p></div>
          <div className="feature-card"><span className="feature-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.5A8 8 0 1 1 21 12z"/></svg></span><h3>Messages that expire</h3><p>Messages disappear after the room's retention timer. They are never saved to a database.</p></div>
          <div className="feature-card"><span className="feature-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg></span><h3>Voice notes and calls</h3><p>Send a voice note or start a voice call right inside the room.</p></div>
          <div className="feature-card"><span className="feature-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/></svg></span><h3>Light or dark</h3><p>Switch theme and accent colour to suit you. Built to feel right on a phone.</p></div>
        </div>
      </section>

      <section id="why-vanta" className="section why-vanta-section">
        <span className="section-label">PHILOSOPHY</span>
        <h2 className="section-title-new">Temporary communication without permanent history.</h2>

        <div className="why-vanta-positioning-intro">
          <p>
            Most communication platforms are built around identities, profiles, and permanent history.
            Vanta is built around the conversation itself.
          </p>
          <p className="positioning-steps">
            Create a room. Invite participants. Have the conversation. Move on.
          </p>
        </div>

        {/* Desktop-only Table */}
        <div className="comparison-table-wrapper desktop-only">
          <table className="vanta-comparison-table">
            <thead>
              <tr>
                <th>Traditional Platforms</th>
                <th className="highlighted-header">Vanta</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Accounts Required</td>
                <td className="highlighted-cell">No Account Required</td>
              </tr>
              <tr>
                <td>Permanent Profiles</td>
                <td className="highlighted-cell">No Profiles</td>
              </tr>
              <tr>
                <td>Long-Term Message History</td>
                <td className="highlighted-cell">Temporary Conversations</td>
              </tr>
              <tr>
                <td>Identity-Focused</td>
                <td className="highlighted-cell">Conversation-Focused</td>
              </tr>
              <tr>
                <td>Conversations Persist</td>
                <td className="highlighted-cell">Automatic Expiration</td>
              </tr>
              <tr>
                <td>Data Stored Indefinitely</td>
                <td className="highlighted-cell">Temporary By Design</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Mobile-only stacked comparison cards */}
        <div className="comparison-cards-wrapper mobile-only">
          <div className="comparison-card">
            <h4 className="comparison-card-title">Identity & Accounts</h4>
            <div className="comparison-card-row">
              <span className="side-label">Traditional</span>
              <span className="side-value traditional">Accounts Required</span>
            </div>
            <div className="comparison-card-row highlighted">
              <span className="side-label">Vanta</span>
              <span className="side-value vanta-value">No Account Required</span>
            </div>
          </div>

          <div className="comparison-card">
            <h4 className="comparison-card-title">User Profiles</h4>
            <div className="comparison-card-row">
              <span className="side-label">Traditional</span>
              <span className="side-value traditional">Permanent Profiles</span>
            </div>
            <div className="comparison-card-row highlighted">
              <span className="side-label">Vanta</span>
              <span className="side-value vanta-value">No Profiles</span>
            </div>
          </div>

          <div className="comparison-card">
            <h4 className="comparison-card-title">Message Retention</h4>
            <div className="comparison-card-row">
              <span className="side-label">Traditional</span>
              <span className="side-value traditional">Long-Term History</span>
            </div>
            <div className="comparison-card-row highlighted">
              <span className="side-label">Vanta</span>
              <span className="side-value vanta-value">Temporary Conversations</span>
            </div>
          </div>

          <div className="comparison-card">
            <h4 className="comparison-card-title">Core Philosophy</h4>
            <div className="comparison-card-row">
              <span className="side-label">Traditional</span>
              <span className="side-value traditional">Identity-Focused</span>
            </div>
            <div className="comparison-card-row highlighted">
              <span className="side-label">Vanta</span>
              <span className="side-value vanta-value">Conversation-Focused</span>
            </div>
          </div>

          <div className="comparison-card">
            <h4 className="comparison-card-title">Room Expiration</h4>
            <div className="comparison-card-row">
              <span className="side-label">Traditional</span>
              <span className="side-value traditional">Conversations Persist</span>
            </div>
            <div className="comparison-card-row highlighted">
              <span className="side-label">Vanta</span>
              <span className="side-value vanta-value">Automatic Expiration</span>
            </div>
          </div>

          <div className="comparison-card">
            <h4 className="comparison-card-title">Data Storage</h4>
            <div className="comparison-card-row">
              <span className="side-label">Traditional</span>
              <span className="side-value traditional">Stored Indefinitely</span>
            </div>
            <div className="comparison-card-row highlighted">
              <span className="side-label">Vanta</span>
              <span className="side-value vanta-value">Temporary By Design</span>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ SECTION */}
      <section id="use-cases" className="section usecases-section">
        <span className="section-label">MADE FOR MOMENTS LIKE</span>
        <h2 className="section-title-new">Talk now. Leave no trail.</h2>
        <div className="usecases-grid">
          <div className="usecase-card"><h3>Study group</h3><p>Clear a doubt with your batch, then let the room close.</p></div>
          <div className="usecase-card"><h3>Quick team huddle</h3><p>Sort something out in five minutes without setting up a workspace.</p></div>
          <div className="usecase-card"><h3>Class or event</h3><p>Put everyone in one place with a single link.</p></div>
          <div className="usecase-card"><h3>Friends</h3><p>Plan the weekend, share a voice note, and move on.</p></div>
        </div>
      </section>

      <section id="faq" className="section faq-section">
        <span className="section-label">QUESTIONS & ANSWERS</span>
        <h2 className="section-title-new">Frequently Asked Questions</h2>
        <div className="faq-list">
          {faqItems.map((item, index) => (
            <div className={`faq-item ${activeFaqIndex === index ? 'active' : ''}`} key={index}>
              <button className="faq-question" onClick={() => toggleFaq(index)}>
                <span>{item.question}</span>
                <span className="faq-arrow">
                  {activeFaqIndex === index ? (
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  )}
                </span>
              </button>
              <div className="faq-answer">
                <p>{item.answer}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 5 — FINAL CTA */}
      <section className="section final-cta-section">
        <div className="final-cta-card">
          <div className="final-cta-left">
            <h2>Not every conversation is meant to last forever.</h2>
            <p>Create a room. Share a link. Have the conversation. Move on.</p>
          </div>
          <div className="final-cta-right">
            <button className="btn-hero-primary" onClick={() => setIsCreateModalOpen(true)}>
              Create Room
            </button>
            <button className="btn-hero-secondary" onClick={() => setIsJoinModalOpen(true)}>
              Join Room
            </button>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="new-vanta-footer">
        <div className="footer-top-new">
          <div className="footer-column brand-column">
            <div className="footer-logo"><img className="logo-mark" src="/icons/vanta.svg" alt="" width="18" height="18" /> VANTA</div>
            <p className="footer-description">Private temporary communication without accounts.</p>
            <p className="footer-philosophy">Built for conversations, not archives.</p>
          </div>

          <div className="footer-column">
            <h4 className="footer-column-title">Product</h4>
            <ul className="footer-column-links">
              <li><a href="#how-it-works">How It Works</a></li>
              <li><a href="#why-vanta">Why Vanta</a></li>
              <li><a href="#faq">FAQ</a></li>
            </ul>
          </div>

          <div className="footer-column">
            <h4 className="footer-column-title">Legal</h4>
            <ul className="footer-column-links">
              <li><a href="#privacy">Privacy Policy</a></li>
              <li><a href="#terms">Terms & Conditions</a></li>
            </ul>
          </div>

          <div className="footer-column">
            <h4 className="footer-column-title">Contact</h4>
            <ul className="footer-column-links">
              <li><a href="#contact">Contact</a></li>
              <li><a href="#support">Support</a></li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom-new">
          <p>© Vanta</p>
          <a className="made-by-kreation" href="https://kreation-three.vercel.app" target="_blank" rel="noopener noreferrer" aria-label="Made by KREATION"><span>Made by</span><img src="/kreation-wordmark.webp" alt="KREATION" width="138" height="46" loading="lazy" /><span className="mk-heart" aria-hidden="true">&#9829;</span></a>
        </div>
      </footer>

      {/* CREATE ROOM MODAL */}
      {isCreateModalOpen && (
        <div className="modal-backdrop" onClick={closeModals}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <button className="btn-modal-close" onClick={closeModals} aria-label="Close"><IconX /></button>
            <form className="form-container" onSubmit={handleCreateSubmit}>
              <h2>Create a New Room</h2>

              {error && (
                <div className="error-message">
                  {typeof error === 'string' && error}
                </div>
              )}

              <div className="form-group">
                <label htmlFor="hostDisplayName">Your Name *</label>
                <input
                  type="text"
                  id="hostDisplayName"
                  placeholder="Enter your display name"
                  value={createForm.hostDisplayName}
                  onChange={(e) => setCreateForm({ ...createForm, hostDisplayName: e.target.value })}
                  required
                  autoFocus
                />
                <small className="field-help">Displayed to other participants.</small>
              </div>

              <div className="form-group">
                <label htmlFor="roomName">Room name / topic (optional)</label>
                <input
                  type="text"
                  id="roomName"
                  placeholder="e.g. Friday plan"
                  maxLength={40}
                  value={createForm.roomName}
                  onChange={(e) => setCreateForm({ ...createForm, roomName: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label htmlFor="memberLimit">Member Limit *</label>
                <select
                  id="memberLimit"
                  value={createForm.memberLimit}
                  onChange={(e) => setCreateForm({ ...createForm, memberLimit: e.target.value })}
                >
                  <option value="2">2 members</option>
                  <option value="5">5 members</option>
                  <option value="15">15 members</option>
                  <option value="25">25 members</option>
                  <option value="50">50 members</option>
                  <option value="100">100 members</option>
                </select>
                <small className="field-help">Maximum number of participants allowed in this room.</small>
              </div>

              <div className="form-group">
                <label htmlFor="password">Password (Optional)</label>
                <input
                  type="password"
                  id="password"
                  placeholder="Set a room password"
                  value={createForm.password}
                  onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                />
                <small className="field-help">
                  With a password, this room is end-to-end encrypted: messages are locked on each
                  device, and the password is the key. Anyone who knows it can read the room.
                </small>
                <small className="field-help">
                  Leave it empty and the room is open: anyone with the room code walks in, and
                  messages are not encrypted.
                </small>
              </div>

              <div className="form-group">
                <label htmlFor="autoDeleteMinutes">Delete messages after</label>
                <select
                  id="autoDeleteMinutes"
                  value={createForm.autoDeleteMinutes}
                  onChange={(e) => setCreateForm({ ...createForm, autoDeleteMinutes: e.target.value })}
                >
                  <option value="1">1 minute</option>
                  <option value="5">5 minutes</option>
                  <option value="15">15 minutes</option>
                  <option value="0">Off (keep until room ends)</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="roomLifespanMinutes">Room lasts for</label>
                <select
                  id="roomLifespanMinutes"
                  value={createForm.roomLifespanMinutes}
                  onChange={(e) => setCreateForm({ ...createForm, roomLifespanMinutes: e.target.value })}
                >
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                  <option value="60">1 hour</option>
                  <option value="120">2 hours</option>
                  <option value="240">4 hours</option>
                  <option value="720">12 hours</option>
                </select>
              </div>

              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? (wakingServer ? 'Waking the server...' : 'Creating...') : 'Create Room'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* CHECKING AN INVITE LINK */}
      {joinLookup.status === 'checking' && (
        <div className="modal-backdrop">
          <div className="modal-content expired-room-card" role="status" aria-live="polite">
            <div className="expired-room-body">
              <span className="expired-room-icon"><IconClock size={20} /></span>
              <h2>Checking the room...</h2>
            </div>
          </div>
        </div>
      )}

      {/* EXPIRED INVITE LINK */}
      {joinLookup.status === 'expired' && (
        <div className="modal-backdrop" onClick={closeExpiredRoom}>
          <div className="modal-content expired-room-card" onClick={(e) => e.stopPropagation()}>
            <button className="btn-modal-close" onClick={closeExpiredRoom} aria-label="Close"><IconX /></button>
            <div className="expired-room-body">
              <span className="expired-room-icon"><IconClock size={20} /></span>
              <h2>This room is no longer available</h2>
              <p>
                The invite link has stopped working, and the messages are gone with it.
                There is nothing left to join.
              </p>
              <button
                type="button"
                className="btn-primary"
                onClick={() => { closeExpiredRoom(); setIsCreateModalOpen(true); }}
              >
                Create a new room
              </button>
            </div>
          </div>
        </div>
      )}

      {/* JOIN ROOM MODAL */}
      {isJoinModalOpen && (
        <div className="modal-backdrop" onClick={closeModals}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <button className="btn-modal-close" onClick={closeModals} aria-label="Close"><IconX /></button>
            <form className="form-container" onSubmit={handleJoinSubmit}>
              <h2>Join a Room</h2>

              {error && (
                <div className="error-message">
                  {error === 'ROOM_NOT_FOUND' && 'Room not found'}
                  {error === 'ROOM_EXPIRED' && 'Room has expired'}
                  {error === 'ROOM_FULL' && 'Room is full'}
                  {error === 'INVALID_DISPLAY_NAME' && 'Please enter a display name'}
                  {error === 'INVALID_DATA' && 'Please fill in all fields'}
                  {typeof error === 'string' && !['ROOM_NOT_FOUND', 'ROOM_EXPIRED', 'ROOM_FULL', 'INVALID_DISPLAY_NAME', 'INVALID_DATA'].includes(error) && error}
                </div>
              )}

              {roomId ? (
                <div className="form-group">
                  <label>Room</label>
                  <div className="join-room-chip">
                    <span className="join-room-code">{joinForm.roomId}</span>
                    {joinLookup.roomName && <span className="join-room-name">{joinLookup.roomName}</span>}
                  </div>
                </div>
              ) : (
                <div className="form-group">
                  <label htmlFor="roomId">Room ID *</label>
                  <input
                    type="text"
                    id="roomId"
                    placeholder="Enter room ID"
                    value={joinForm.roomId}
                    onChange={(e) => setJoinForm({ ...joinForm, roomId: e.target.value.toUpperCase() })}
                    required
                    autoFocus
                  />
                </div>
              )}

              <div className="form-group">
                <label htmlFor="displayName">Your Name *</label>
                <input
                  type="text"
                  id="displayName"
                  placeholder="Enter your display name"
                  value={joinForm.displayName}
                  onChange={(e) => setJoinForm({ ...joinForm, displayName: e.target.value })}
                  required
                  autoFocus={Boolean(roomId)}
                />
              </div>

              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? (wakingServer ? 'Waking the server...' : 'Joining...') : 'Join Room'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
