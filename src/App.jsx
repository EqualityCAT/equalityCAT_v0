import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowRight, BookOpen, Check, CheckCircle2, ChevronRight, CircleHelp, Cloud, FileText, Hand, Heart, Home, Info, Keyboard, Menu, MessageCircle, MoreHorizontal, Play, Search, Settings, ShieldCheck, Sparkles, Subtitles, Sun, Volume2, Wifi, WifiOff, Camera, CameraOff, RefreshCw, ScanFace, LockKeyhole, FileDown, BookMarked, CircleAlert, ExternalLink, X
} from 'lucide-react';

import { PHRASE_DATA_VERSION, PHRASES } from './data/phrases.js';
import {
  ALL_CATEGORY_ID,
  filterPhrases,
  findExactPhrase,
  getCategoryFilters,
  getCategoryLabel,
  getDefaultPhrase,
  getMediaReadinessSummary,
  getPhrasesByIds,
  getPhraseById,
  hasAudio,
  hasSignVideo,
  isCommunityReviewed,
} from './services/phraseService.js';
import { isCameraSupported, startCameraStream, stopCameraStream } from './services/cameraService.js';
import { playLocalAudio, stopAudio } from './services/audioService.js';
import { copyText } from './utils/clipboard.js';
import { usePersistentBoolean } from './hooks/usePersistentBoolean.js';
import { useAslRecognition, warmUpAslRecognition } from './hooks/useAslRecognition.js';
import { stopSpeaking } from './services/ttsService.js';
import { AslBadge } from './components/AslBadge.jsx';
import { AslResultCard } from './components/AslResultCard.jsx';
import { AslWordList } from './components/AslWordList.jsx';
import { AslLiveTranscript } from './components/AslLiveTranscript.jsx';
import { ASL_ENABLED, KSL_PHRASE_PAGES } from './config/features.js';

const ASL_STATUS = {
  loading: 'Loading the ASL model…',
  countdown: 'Get ready…',
  recording: 'Recording your sign…',
  reading: 'Reading the video…',
  analyzing: 'Finding hands and recognising…',
};

const NAV_ITEMS = [
  { id: 'home', label: 'Overview', icon: Home },
  { id: 'sign', label: 'Sign to Khmer', icon: Camera },
  ...(KSL_PHRASE_PAGES ? [
    { id: 'speak', label: 'Khmer to Sign', icon: MessageCircle },
    { id: 'phrases', label: 'Phrasebook', icon: BookOpen },
  ] : []),
  ...(ASL_ENABLED ? [{ id: 'asl-words', label: 'ASL word list', icon: BookMarked }] : []),
  { id: 'documents', label: 'Help & documents', icon: FileText },
];

const PAGE_META = {
  home: ['Welcome to SignBridge', 'A little more understanding can change an everyday interaction.'],
  sign: ['Sign to Khmer', ASL_ENABLED ? 'ASL proof of concept: recognise one American Sign Language sign as English text.' : 'Preview the camera flow. The recognition model is not connected yet.'],
  speak: ['Khmer to Sign', 'Choose a message and show its approved sign-language response.'],
  phrases: ['Phrasebook', 'Everyday phrases, ready when you need them.'],
  'asl-words': ['ASL word list', 'ASL PoC: every sign the model knows, with a draft Khmer meaning.'],
  documents: ['Help & documents', 'Guides and project information saved with this prototype.'],
  settings: ['Settings', 'Make SignBridge more comfortable and accessible to use.'],
};

function useOnlineStatus() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

function App() {
  const [page, setPage] = useState('home');
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState('');
  const [favorites, setFavorites] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('sb-favorites') || '[]');
      return Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const [largeText, setLargeText] = usePersistentBoolean('sb-large-text');
  const [highContrast, setHighContrast] = usePersistentBoolean('sb-high-contrast');
  const [selectedPhrase, setSelectedPhrase] = useState(() => getDefaultPhrase());
  const [installPrompt, setInstallPrompt] = useState(null);
  const toastTimerRef = useRef(null);
  const online = useOnlineStatus();

  useEffect(() => {
    try {
      localStorage.setItem('sb-favorites', JSON.stringify(favorites));
    } catch {
      // Favorites remain available for this session if storage is blocked.
    }
  }, [favorites]);

  useEffect(() => {
    const handleInstall = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener('beforeinstallprompt', handleInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleInstall);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
  }, []);

  const notify = useCallback((message) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 3200);
  }, []);

  const go = (target) => {
    setPage(target);
    setMobileNav(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleFavorite = (id) => {
    setFavorites((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const installApp = async () => {
    if (!installPrompt) {
      notify('To install: open your browser menu and choose “Install app” or “Add to Home Screen”.');
      return;
    }
    installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const meta = PAGE_META[page] || PAGE_META.home;

  return (
    <div className={`app-shell ${largeText ? 'large-text' : ''} ${highContrast ? 'high-contrast' : ''}`}>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <Sidebar page={page} go={go} online={online} onInstall={installApp} />
      {mobileNav && <button type="button" className="mobile-backdrop" aria-label="Close menu" onClick={() => setMobileNav(false)} />}
      <div className={`mobile-drawer ${mobileNav ? 'open' : ''}`} aria-hidden={!mobileNav} inert={mobileNav ? undefined : ''}>
        <SidebarContent page={page} go={go} online={online} onInstall={installApp} mobile />
      </div>
      <main className="main-area" id="main-content" tabIndex={-1}>
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" aria-label="Open menu" onClick={() => setMobileNav(true)}><Menu size={20} /></button>
            <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{meta[0]}</strong></div>
          </div>
          <div className="topbar-actions">
            <div className={`connection-pill ${online ? 'is-online' : 'is-offline'}`}>
              {online ? <Wifi size={14} /> : <WifiOff size={14} />}
              <span>{online ? 'Online' : 'Offline'}</span>
              <span className="connection-dot" />
            </div>
            <button className="help-icon" title="Help" aria-label="Open help and documents" onClick={() => go('documents')}><CircleHelp size={18} /></button>
            <div className="user-avatar" title="Guest profile">G</div>
          </div>
        </header>

        <div className="page-wrap">
          {page === 'home' && <HomePage go={go} setSelectedPhrase={setSelectedPhrase} notify={notify} />}
          {page === 'sign' && <SignToKhmer notify={notify} />}
          {KSL_PHRASE_PAGES && page === 'speak' && <KhmerToSign selectedPhrase={selectedPhrase} setSelectedPhrase={setSelectedPhrase} notify={notify} />}
          {KSL_PHRASE_PAGES && page === 'phrases' && <Phrasebook favorites={favorites} toggleFavorite={toggleFavorite} setSelectedPhrase={setSelectedPhrase} go={go} />}
          {ASL_ENABLED && page === 'asl-words' && <AslWordList />}
          {page === 'documents' && <DocumentsPage notify={notify} />}
          {page === 'settings' && <SettingsPage online={online} largeText={largeText} setLargeText={setLargeText} highContrast={highContrast} setHighContrast={setHighContrast} notify={notify} />}
        </div>
        <footer className="footer-note">
          <span>SignBridge Cambodia <span className="footer-separator">·</span> Prototype v0.1</span>
          <span><ShieldCheck size={13} /> Camera stays on this device in this demo</span>
        </footer>
      </main>
      {toast && <div className="toast" role="status"><CheckCircle2 size={17} />{toast}</div>}
    </div>
  );
}

function Brand() {
  return <div className="brand-lockup">
    <div className="brand-mark"><span className="brand-loop">↗</span><span className="brand-dot" /></div>
    <div><div className="brand-name">signbridge<span>.</span></div><div className="brand-region">CAMBODIA</div></div>
  </div>;
}

function Sidebar({ page, go, online, onInstall }) {
  return <aside className="sidebar desktop-sidebar"><SidebarContent page={page} go={go} online={online} onInstall={onInstall} /></aside>;
}

function SidebarContent({ page, go, online, onInstall, mobile = false }) {
  return <>
    <div className="sidebar-top"><Brand />{mobile && <button type="button" className="icon-button close-drawer" aria-label="Close menu" onClick={() => go(page)}><X size={18}/></button>}</div>
    <div className="workspace-label">WORKSPACE</div>
    <nav className="primary-nav" aria-label="Main navigation">
      {NAV_ITEMS.map(({ id, label, icon: Icon }) => <button type="button" key={id} className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}>
        <Icon size={18} strokeWidth={page === id ? 2.2 : 1.8} /><span>{label}</span>{id === 'sign' && <span className="nav-new">DEMO</span>}
      </button>)}
    </nav>
    <div className="sidebar-divider" />
    <div className="workspace-label">PREFERENCES</div>
    <button type="button" className={`nav-item ${page === 'settings' ? 'active' : ''}`} aria-current={page === 'settings' ? 'page' : undefined} onClick={() => go('settings')}><Settings size={18}/><span>Settings</span></button>
    <div className="sidebar-spacer" />
    <div className="offline-card">
      <div className="offline-card-icon"><ShieldCheck size={18}/></div>
      <div className="offline-card-title">Your communication, private.</div>
      <div className="offline-card-copy">Core features are being designed to work on your device.</div>
      <div className="offline-status-line"><span className={`status-led ${online ? 'online' : 'offline'}`} />{online ? 'Connected' : 'Offline mode'}</div>
      <button type="button" className="offline-card-link" onClick={onInstall}>Install app <ArrowRight size={14}/></button>
    </div>
    <div className="sidebar-profile"><div className="profile-avatar">G</div><div className="profile-text"><strong>Guest user</strong><span>Personal workspace</span></div><MoreHorizontal size={18} className="profile-more"/></div>
  </>;
}

function PageHeading({ eyebrow, title, description, action }) {
  return <div className="page-heading">
    <div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>
    {action && <div className="heading-action">{action}</div>}
  </div>;
}

function HomePage({ go, setSelectedPhrase }) {
  const quick = getPhrasesByIds(['help', 'hospital', 'thanks', 'price']);
  return <>
    <PageHeading eyebrow="A MORE CONNECTED EVERYDAY" title="Communication, made easier." description="A simple bridge between Cambodian Sign Language and spoken Khmer." action={<div className="prototype-badge"><span /> EARLY ACCESS PROTOTYPE</div>} />
    <section className="hero-panel">
      <div className="hero-copy">
        <div className="hero-kicker"><Sparkles size={14}/> SIMPLE. HUMAN. ACCESSIBLE.</div>
        <h2>Every conversation<br/>starts with <em>understanding.</em></h2>
        <p>Choose how you'd like to communicate. SignBridge helps you share everyday messages in a way that works for both of you.</p>
        <div className="hero-actions">
          <button className="btn btn-white" onClick={() => go('sign')}><Camera size={17}/> Open camera <ArrowRight size={16}/></button>
          {KSL_PHRASE_PAGES && <button className="hero-text-btn" onClick={() => go('speak')}>Respond with a sign <ArrowRight size={15}/></button>}
        </div>
        <div className="hero-trust"><span><LockKeyhole size={13}/> Device-first privacy</span><span><WifiOff size={13}/> Offline-ready design</span></div>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/>
        <div className="hero-glow"/>
        <div className="floating-note note-top"><span className="note-icon note-teal"><Hand size={17}/></span><span><b>Sample phrase</b><small>Illustrative demo</small></span><CheckCircle2 size={16} className="note-check"/></div>
        <div className="phone-mock">
          <div className="phone-speaker"/><div className="phone-screen">
            <div className="phone-screen-top"><span>SignBridge</span><span className="phone-demo-tag">DEMO</span></div>
            <div className="phone-camera-visual"><div className="camera-corner c1"/><div className="camera-corner c2"/><div className="camera-corner c3"/><div className="camera-corner c4"/><div className="hand-illustration"><Hand size={86} strokeWidth={1.15}/></div><span className="scan-line"/></div>
            <div className="phone-result"><small>KHMER MESSAGE</small><strong>ខ្ញុំត្រូវការជំនួយ</strong><span>I need help</span></div>
          </div>
        </div>
        <div className="floating-note note-bottom"><div className="sound-bars"><i/><i/><i/><i/><i/><i/></div><span><b>Khmer voice</b><small>Planned local audio</small></span><span className="note-play"><Play size={12} fill="currentColor"/></span></div>
        <div className="hero-spark spark-a">✳</div><div className="hero-spark spark-b">✦</div>
      </div>
    </section>

    {KSL_PHRASE_PAGES
      ? <div className="section-heading-row"><div><div className="eyebrow">CHOOSE YOUR SIDE</div><h2 className="section-title">How would you like to communicate?</h2></div><span className="section-aside">Two simple ways to connect</span></div>
      : <div className="section-heading-row"><div><div className="eyebrow">ASL PROOF OF CONCEPT</div><h2 className="section-title">What would you like to do?</h2></div><span className="section-aside">American Sign Language, not Cambodian Sign Language</span></div>}
    <div className="mode-grid">
      <button className="mode-card mode-sign" onClick={() => go('sign')}>
        <div className="mode-card-top"><span className="mode-icon"><Camera size={21}/></span><span className="mode-arrow"><ArrowUpRightIcon/></span></div>
        <div className="mode-card-content"><span className="mode-label">FOR SIGNERS</span><h3>Sign to Khmer</h3><p>{ASL_ENABLED ? 'Try the American Sign Language proof of concept. The Cambodian Sign Language model is still in development.' : 'Use your camera to preview a phrase flow. The trained recognition model is still in development.'}</p><span className="mode-link">Open camera <ArrowRight size={15}/></span></div>
        <div className="mode-watermark"><Hand size={112}/></div>
      </button>
      {KSL_PHRASE_PAGES ? <button className="mode-card mode-speak" onClick={() => go('speak')}>
        <div className="mode-card-top"><span className="mode-icon"><MessageCircle size={21}/></span><span className="mode-arrow"><ArrowUpRightIcon/></span></div>
        <div className="mode-card-content"><span className="mode-label">FOR HEARING USERS</span><h3>Khmer to Sign</h3><p>Choose or type a message. Show its matching sign-language response when approved video is available.</p><span className="mode-link">Choose a message <ArrowRight size={15}/></span></div>
        <div className="mode-watermark"><Subtitles size={112}/></div>
      </button> : <button className="mode-card mode-speak" onClick={() => go('asl-words')}>
        <div className="mode-card-top"><span className="mode-icon"><BookMarked size={21}/></span><span className="mode-arrow"><ArrowUpRightIcon/></span></div>
        <div className="mode-card-content"><span className="mode-label">ASL POC</span><h3>ASL word list</h3><p>Browse the 2,000 American Sign Language signs the model can recognise, with a draft Khmer meaning for each.</p><span className="mode-link">Browse signs <ArrowRight size={15}/></span></div>
        <div className="mode-watermark"><BookOpen size={112}/></div>
      </button>}
    </div>

    {KSL_PHRASE_PAGES && <>
    <div className="section-heading-row quick-heading"><div><div className="eyebrow">EVERYDAY COMMUNICATION</div><h2 className="section-title">Quick phrases</h2></div><button className="subtle-link" onClick={() => go('phrases')}>View all phrases <ArrowRight size={15}/></button></div>
    <div className="quick-grid">
      {quick.map((phrase) => <PhraseMini key={phrase.id} phrase={phrase} onClick={() => { setSelectedPhrase(phrase); go('speak'); }} />)}
    </div>
    </>}
    <div className="home-bottom-note"><div className="home-note-icon"><Info size={18}/></div><div><strong>A thoughtful first step.</strong><p>SignBridge is an early prototype. Phrase meanings, sign videos, and AI recognition must be reviewed with Cambodian Deaf signers before real-world use.</p></div><button onClick={() => go('documents')}>Read project notes <ArrowRight size={14}/></button></div>
  </>;
}

function ArrowUpRightIcon() { return <ArrowRight size={17} className="arrow-diagonal"/>; }

function PhraseMini({ phrase, onClick }) {
  return <button className="phrase-mini" onClick={onClick}><div className={`phrase-mini-icon ${phrase.color}`}><MessageCircle size={17}/></div><div className="phrase-mini-text"><strong>{phrase.en}</strong><span lang="km">{phrase.km}</span></div><ChevronRight size={17} className="phrase-mini-chevron"/></button>;
}

function SignToKhmer({ notify }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);
  const mountedRef = useRef(true);
  const startingRef = useRef(false);
  const [cameraState, setCameraState] = useState('idle');
  const [cameraError, setCameraError] = useState('');
  const [snapshot, setSnapshot] = useState('');
  const [showSample, setShowSample] = useState(false);
  const [source, setSource] = useState(ASL_ENABLED ? 'upload' : 'camera');
  const [upload, setUpload] = useState(null);
  const fileInputRef = useRef(null);
  const asl = useAslRecognition();
  const isUpload = source === 'upload';
  const demoPhrase = getPhraseById('help') || getDefaultPhrase();
  const mediaSummary = getMediaReadinessSummary();
  const isLive = cameraState === 'live';
  const isStarting = cameraState === 'starting';

  const stopCamera = useCallback(() => {
    stopCameraStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    if (mountedRef.current) setCameraState('idle');
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    // Load the ASL model and start hand/body tracking now, so the first recognition does not wait for it.
    if (ASL_ENABLED) warmUpAslRecognition().catch(() => {}); // a failure is shown when recognition runs
    return () => {
      mountedRef.current = false;
      stopCameraStream(streamRef.current);
      streamRef.current = null;
      stopAudio();
      stopSpeaking();
    };
  }, []);

  useEffect(() => () => { if (upload) URL.revokeObjectURL(upload.url); }, [upload]);

  const chooseSource = (next) => {
    if (next === source) return;
    asl.cancel();
    stopCamera();
    setCameraError('');
    setSnapshot('');
    setSource(next);
  };

  const chooseFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    asl.cancel();
    setUpload({ file, url: URL.createObjectURL(file) });
  };

  const stopLiveCamera = () => {
    if (asl.busy) asl.cancel();
    stopCamera();
  };

  const startCamera = async () => {
    setCameraError('');
    if (startingRef.current) return;
    if (!isCameraSupported()) {
      setCameraError('Camera access is unavailable. Open this app on HTTPS or localhost and use a supported browser.');
      return;
    }

    startingRef.current = true;
    setCameraState('starting');
    try {
      stopCameraStream(streamRef.current);
      const stream = await startCameraStream();
      if (!mountedRef.current) {
        stopCameraStream(stream);
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if (!mountedRef.current) {
        stopCameraStream(stream);
        streamRef.current = null;
        return;
      }

      setCameraState('live');
      setSnapshot('');
    } catch (error) {
      stopCameraStream(streamRef.current);
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      if (!mountedRef.current) return;

      setCameraState('idle');
      setCameraError(error.code === 'CAMERA_PERMISSION_DENIED'
        ? 'Camera permission was blocked. Allow camera access in your browser settings and try again.'
        : 'We could not start the camera. Check that it is connected and not being used by another app.');
    } finally {
      startingRef.current = false;
    }
  };

  const captureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) {
      notify('The camera frame is not ready yet. Start the camera and try again.');
      return;
    }

    const context = canvas.getContext('2d');
    if (!context) {
      notify('Frame capture is unavailable in this browser.');
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    setSnapshot(canvas.toDataURL('image/jpeg', 0.82));
    notify('Frame captured locally for preview. It has not been analyzed by an AI model.');
  };

  const runDemo = () => {
    setShowSample(true);
    notify('Showing a simulated sample result. The trained KSL model is not connected yet.');
  };

  const closeSample = () => {
    stopAudio();
    setShowSample(false);
  };

  const playSampleAudio = async () => {
    if (!hasAudio(demoPhrase)) {
      notify('Khmer audio is not bundled yet. Add a consented, community-reviewed local audio file to enable playback.');
      return;
    }

    try {
      await playLocalAudio(demoPhrase.media.audio);
    } catch {
      notify('The local Khmer audio file could not be played.');
    }
  };

  const copySampleText = async () => {
    try {
      await copyText(demoPhrase.km);
      notify('Sample Khmer text copied.');
    } catch {
      notify('Copy is unavailable in this browser.');
    }
  };

  const sourcePicker = <div className="category-pills asl-source" role="group" aria-label="Video source">{[['upload', 'Upload video'], ['camera', 'Use camera'], ['live', 'Live transcript (ASL)']].map(([id, label]) => <button key={id} type="button" className={source === id ? 'selected' : ''} aria-pressed={source === id} onClick={() => chooseSource(id)}>{label}</button>)}</div>;

  return <>
    <PageHeading eyebrow="SIGNER EXPERIENCE" title="Let your hands speak." description={ASL_ENABLED ? 'Upload or record one American Sign Language sign, or sign live for a running transcript. Your video is processed on this device.' : 'Position yourself in the frame and capture a supported phrase. Your camera preview stays on this device.'} action={<div className="privacy-pill"><LockKeyhole size={14}/> On-device preview</div>} />
    <div className="sign-workspace">
      {ASL_ENABLED && source === 'live' ? <AslLiveTranscript sourcePicker={sourcePicker}/> : <section className="camera-card panel-card">
        <div className="panel-header"><div><div className="panel-title">Sign capture</div><div className="panel-subtitle">Keep your hands and upper body in view</div></div><span className={`capture-status ${isLive ? 'recording' : isStarting ? 'starting' : ''}`}><i/>{isLive ? 'CAMERA ON' : isStarting ? 'STARTING…' : 'CAMERA OFF'}</span></div>
        {ASL_ENABLED && sourcePicker}
        <div className={`camera-stage ${isLive ? 'camera-active' : ''}`}>
          <video ref={videoRef} className={`camera-video ${isLive ? 'visible' : ''}`} autoPlay playsInline muted />
          {isUpload && upload && <video key={upload.url} src={upload.url} className="camera-video visible upload-preview" aria-label="Uploaded video preview" controls loop playsInline muted />}
          {isUpload && !upload && <div className="camera-placeholder"><strong>Your video will appear here</strong><p>Choose a short clip of one ASL sign. It is processed on this device and is not uploaded to a server.</p></div>}
          {!isUpload && !isLive && <div className="camera-placeholder"><div className="camera-placeholder-orbit"><div className="camera-placeholder-icon"><Camera size={32}/></div><span className="camera-ring ring-a"/><span className="camera-ring ring-b"/></div><strong>{isStarting ? 'Waiting for camera permission…' : 'Your camera preview will appear here'}</strong><p>Allow camera access to begin. No video is uploaded by this prototype.</p></div>}
          {isLive && <><div className="frame-guide"><span className="fg-tl"/><span className="fg-tr"/><span className="fg-bl"/><span className="fg-br"/></div><div className="camera-hint"><ScanFace size={14}/> Keep your hands within the frame</div></>}
          {snapshot && <div className="snapshot-thumb"><img src={snapshot} alt="Captured camera frame preview"/><span><Check size={12}/> Captured locally</span></div>}
        </div>
        <canvas ref={canvasRef} className="hidden-canvas" />
        {cameraError && <div className="inline-error" role="alert"><CircleAlert size={16}/><span>{cameraError}</span></div>}
        {asl.busy && <div className="asl-status"><span role="status">{ASL_STATUS[asl.status]}{asl.status === 'countdown' ? ` ${asl.count}` : ''}</span><progress max="1" value={['recording', 'analyzing'].includes(asl.status) ? asl.progress : undefined} aria-label="Recognition progress"/></div>}
        {asl.status === 'error' && <div className="inline-error" role="alert"><CircleAlert size={16}/><span>{asl.error}</span></div>}
        {isUpload && <div className="camera-actions">
          <input ref={fileInputRef} type="file" accept="video/*" hidden onChange={chooseFile} />
          <button type="button" className={`btn ${upload ? 'btn-outline' : 'btn-primary'}`} onClick={() => fileInputRef.current?.click()} disabled={asl.busy}><FileDown size={17}/> {upload ? 'Choose another video' : 'Choose video'}</button>
          {asl.busy
            ? <button type="button" className="btn btn-outline" onClick={asl.cancel}><X size={17}/> Cancel</button>
            : <button type="button" className="btn btn-primary" onClick={() => asl.recognizeFile(upload.file)} disabled={!upload}><Hand size={17}/> Recognise sign</button>}
        </div>}
        {!isUpload && <div className="camera-actions">
          {isLive
            ? <button type="button" className="btn btn-outline" onClick={stopLiveCamera}><CameraOff size={17}/> Stop camera</button>
            : <button type="button" className="btn btn-primary" onClick={startCamera} disabled={isStarting}><Camera size={17}/> {isStarting ? 'Starting camera…' : 'Start camera'}</button>}
          <button type="button" className="btn btn-outline" onClick={captureFrame} disabled={!isLive || asl.busy}><ScanFace size={17}/> Capture frame</button>
          {ASL_ENABLED && isLive && (asl.status === 'recording'
            ? <button type="button" className="btn btn-primary" onClick={asl.finishRecording}><Check size={17}/> Done signing</button>
            : <button type="button" className="btn btn-primary" onClick={() => asl.recognizeCamera(videoRef.current)} disabled={asl.busy}><Hand size={17}/> Record sign</button>)}
        </div>}
        <div className="camera-footnote"><ShieldCheck size={14}/> Video frames remain in this browser session. They are not sent to a server.</div>
      </section>}
      <aside className="recognition-side">
        <div className="panel-card instruction-card"><div className="small-icon-bubble teal"><Hand size={19}/></div><h3>How to get a clear capture</h3><ul className="tip-list"><li><span>01</span> Face the camera with good lighting.</li><li><span>02</span> Keep both hands visible when needed.</li><li><span>03</span> Sign naturally and at your usual pace.</li></ul></div>
        <div className="panel-card model-card"><div className="model-card-heading"><div className="small-icon-bubble lavender"><Sparkles size={18}/></div>{ASL_ENABLED ? <AslBadge/> : <span className="model-tag">DEMO BUILD</span>}</div><h3>Recognition engine</h3><p>{ASL_ENABLED ? 'Recognises single American Sign Language signs from a 2,000-word list and often gets them wrong. There is no Cambodian Sign Language model yet.' : 'The camera works, but the trained Cambodian Sign Language model has not yet been connected.'}</p>{ASL_ENABLED && <div className="model-progress-label"><span>ASL model</span><strong>On this device</strong></div>}<div className="model-progress-label"><span>{ASL_ENABLED ? 'Cambodian model' : 'Recognition model'}</span><strong>Not connected</strong></div><div className="model-progress-label"><span>Approved sign videos</span><strong>{mediaSummary.withSignVideo} of {mediaSummary.total}</strong></div><button type="button" className="text-action" onClick={runDemo}>Preview a sample result <ArrowRight size={15}/></button></div>
      </aside>
    </div>
    {asl.status === 'done' && <AslResultCard result={asl.result} onClose={asl.cancel} notify={notify}/>}
    {showSample && <section className="result-card demo-result" aria-live="polite"><div className="result-topline"><div className="result-title"><span className="result-check"><Sparkles size={17}/></span><div><strong>Sample recognition result</strong><small>Simulated UI output · draft phrase content · not a live AI prediction</small></div></div><button type="button" className="icon-button" aria-label="Close sample result" onClick={closeSample}><X size={18}/></button></div><div className="result-message"><span className="result-label">KHMER MESSAGE</span><div className="khmer-large" lang="km">{demoPhrase.km}</div><div className="result-english">{demoPhrase.en}</div></div><div className="result-meta"><span><Activity size={14}/> Confidence: not available in this demo</span><span><Info size={14}/> Illustrative only</span></div><div className="result-actions"><button type="button" className="btn btn-primary" onClick={playSampleAudio}><Volume2 size={16}/> Play Khmer audio</button><button type="button" className="btn btn-outline" onClick={copySampleText}><Subtitles size={16}/> Copy Khmer text</button></div></section>}
    <div className="prototype-disclaimer"><Info size={16}/><p><strong>Prototype transparency:</strong> {ASL_ENABLED ? 'ASL PoC results come from a real model trained on American Sign Language videos, not Cambodian Sign Language. The sample phrase result is still simulated. Do not use either for medical, legal or emergency communication.' : 'Camera preview and frame capture are functional. Any sample phrase result shown above is simulated until a trained, signer-tested KSL recognition model is integrated. No model confidence score is shown.'}</p></div>
  </>;
}

function KhmerToSign({ selectedPhrase, setSelectedPhrase, notify }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(ALL_CATEGORY_ID);
  const [customText, setCustomText] = useState('');
  const [showCustomNotice, setShowCustomNotice] = useState(false);
  const searchRef = useRef(null);
  const signVideoRef = useRef(null);
  const categories = getCategoryFilters();
  const phrase = selectedPhrase || getDefaultPhrase();
  const reviewed = isCommunityReviewed(phrase);
  const videoAvailable = hasSignVideo(phrase);
  const filtered = useMemo(
    () => filterPhrases({ query, categoryId: category }),
    [query, category],
  );

  useEffect(() => {
    const handleSearchShortcut = (event) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      event.preventDefault();
      searchRef.current?.focus();
    };

    window.addEventListener('keydown', handleSearchShortcut);
    return () => window.removeEventListener('keydown', handleSearchShortcut);
  }, []);

  const matchCustom = () => {
    const found = findExactPhrase(customText);
    if (found) {
      setSelectedPhrase(found);
      setShowCustomNotice(false);
      notify('Supported phrase found in the local phrase library.');
    } else {
      setShowCustomNotice(true);
    }
  };

  const playSignVideo = async () => {
    if (!videoAvailable) {
      notify('No sign video is bundled yet. Add the consented, approved local MP4 for this phrase to enable playback.');
      return;
    }

    if (!signVideoRef.current) {
      notify('The local sign video is not ready yet. Try again in a moment.');
      return;
    }

    try {
      await signVideoRef.current.play();
    } catch {
      notify('The local sign video could not be played.');
    }
  };

  const copyKhmer = async () => {
    try {
      await copyText(phrase.km);
      notify('Khmer phrase copied.');
    } catch {
      notify('Copy is unavailable in this browser.');
    }
  };

  return <>
    <PageHeading eyebrow="HEARING USER EXPERIENCE" title="Share a message in sign." description="Choose a supported Khmer phrase and show its matching sign-language response when approved video is available." action={<div className="privacy-pill"><DatabaseIcon/> Local phrase library</div>} />
    <div className="two-way-layout">
      <section className="panel-card phrase-picker-card">
        <div className="panel-header"><div><div className="panel-title">Choose a message</div><div className="panel-subtitle">Select one of the supported everyday phrases</div></div><span className="count-chip">{PHRASES.length} PHRASES</span></div>
        <div className="search-field"><Search size={17}/><input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search English or Khmer..." aria-label="Search phrases" aria-keyshortcuts="/"/><kbd>/</kbd></div>
        <div className="category-pills">{categories.map((item) => <button type="button" key={item.id} className={category === item.id ? 'selected' : ''} aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>{item.label}</button>)}</div>
        <div className="phrase-select-list">
          {filtered.map((item) => <button type="button" key={item.id} className={`phrase-select-item ${phrase.id === item.id ? 'selected' : ''}`} aria-pressed={phrase.id === item.id} onClick={() => { setSelectedPhrase(item); setShowCustomNotice(false); }}>
            <div className={`phrase-dot ${item.color}`}><MessageCircle size={15}/></div><div className="phrase-select-copy"><strong>{item.en}</strong><span lang="km">{item.km}</span></div>{phrase.id === item.id ? <span className="selected-check"><Check size={14}/></span> : <ChevronRight size={16} className="select-chevron"/>}
          </button>)}
          {filtered.length === 0 && <div className="empty-search"><Search size={20}/><strong>No matching phrase</strong><span>Try another word or browse all categories.</span></div>}
        </div>
        <div className="custom-message-box"><div className="custom-box-title"><Keyboard size={16}/> Type a supported message</div><div className="custom-input-row"><input value={customText} onChange={(e) => { setCustomText(e.target.value); setShowCustomNotice(false); }} onKeyDown={(e) => e.key === 'Enter' && matchCustom()} placeholder="Type an English or Khmer phrase..." aria-label="Type a supported phrase"/><button type="button" className="btn btn-dark" onClick={matchCustom}>Find phrase</button></div>{showCustomNotice && <div className="custom-warning"><Info size={14}/> This prototype only matches phrases in its local library. Try selecting a phrase above.</div>}</div>
      </section>
      <section className="panel-card response-card">
        <div className="panel-header"><div><div className="panel-title">Sign-language response</div><div className="panel-subtitle">Selected phrase preview</div></div><span className="offline-mini"><span/> LOCAL</span></div>
        <div className="selected-message-card"><span className="result-label">YOUR MESSAGE</span><h3 lang="km">{phrase.km}</h3><p>{phrase.en}</p><div className="message-badges"><span className="intent-label">{getCategoryLabel(phrase.categoryId)} · {phrase.intent}</span><span className={`review-badge ${reviewed ? 'reviewed' : 'draft'}`}>{reviewed ? 'Community reviewed' : 'Draft content'}</span></div></div>
        {videoAvailable ? <div className="sign-video-frame"><video key={phrase.id} ref={signVideoRef} className="sign-video-player" controls playsInline preload="metadata" src={phrase.media.signVideo} onError={() => notify('The local sign video could not be loaded. Check that the file is bundled correctly.')} /><div className="video-asset-status"><span className="status-led ready"/> Local sign video</div></div> : <div className="sign-video-placeholder"><div className="video-placeholder-orb"><div><Hand size={39}/></div><span className="video-orbit-one"/><span className="video-orbit-two"/></div><span className="video-placeholder-label">SIGN VIDEO PREVIEW</span><strong>Community-approved sign video</strong><p>The video for this phrase will appear here once a fluent Cambodian signer has recorded and approved it.</p><div className="video-asset-status"><span className="status-led pending"/> Video asset not added yet</div></div>}
        <div className="response-actions"><button type="button" className="btn btn-primary full-width" onClick={playSignVideo}><Play size={16} fill="currentColor"/> Play sign video</button><button type="button" className="btn btn-outline full-width" onClick={copyKhmer}><Subtitles size={16}/> Copy Khmer text</button></div>
        <div className="asset-note"><Info size={14}/> {reviewed ? 'This phrase is marked community reviewed. Confirm the local media consent record before distribution.' : 'Phrase text and intended meaning are draft content and require community review before public use.'}</div>
      </section>
    </div>
  </>;
}

function DatabaseIcon() { return <BookMarked size={14}/>; }

function Phrasebook({ favorites, toggleFavorite, setSelectedPhrase, go }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(ALL_CATEGORY_ID);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const searchRef = useRef(null);
  const categories = getCategoryFilters();
  const filtered = useMemo(() => filterPhrases({
    query,
    categoryId: category,
    onlyFavorites,
    favorites,
  }), [query, category, onlyFavorites, favorites]);

  useEffect(() => {
    const handleSearchShortcut = (event) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      event.preventDefault();
      searchRef.current?.focus();
    };

    window.addEventListener('keydown', handleSearchShortcut);
    return () => window.removeEventListener('keydown', handleSearchShortcut);
  }, []);

  return <>
    <PageHeading eyebrow="YOUR POCKET PHRASEBOOK" title="Find the right words." description="A small collection of everyday messages for more confident interactions." action={<div className="count-chip">{PHRASES.length} PHRASES · EN / KM</div>} />
    <div className="phrasebook-toolbar"><div className="search-field phrasebook-search"><Search size={17}/><input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search phrases..." aria-label="Search phrases" aria-keyshortcuts="/"/><kbd>/</kbd></div><div className="toolbar-right"><button type="button" className={`filter-button ${onlyFavorites ? 'active' : ''}`} aria-pressed={onlyFavorites} onClick={() => setOnlyFavorites(!onlyFavorites)}><Heart size={15} fill={onlyFavorites ? 'currentColor' : 'none'}/> Favorites <span>{favorites.length}</span></button></div></div>
    <div className="category-pills large-pills">{categories.map((item) => <button type="button" key={item.id} className={category === item.id ? 'selected' : ''} aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>{item.label}</button>)}</div>
    <div className="phrasebook-grid">
      {filtered.map((phrase, index) => <div className="phrasebook-card" key={phrase.id}>
        <div className="phrasebook-card-top"><div className={`phrase-dot ${phrase.color}`}><MessageCircle size={15}/></div><span className="phrase-number">{String(index + 1).padStart(2, '0')}</span><button type="button" className={`favorite-button ${favorites.includes(phrase.id) ? 'favorited' : ''}`} onClick={() => toggleFavorite(phrase.id)} aria-label={favorites.includes(phrase.id) ? `Remove ${phrase.en} from favorites` : `Add ${phrase.en} to favorites`}><Heart size={16} fill={favorites.includes(phrase.id) ? 'currentColor' : 'none'}/></button></div>
        <span className="phrase-category-label">{getCategoryLabel(phrase.categoryId).toUpperCase()}</span><h3>{phrase.en}</h3><div className="phrasebook-khmer" lang="km">{phrase.km}</div><div className="phrasebook-card-bottom"><span>{phrase.intent}</span><button type="button" onClick={() => { setSelectedPhrase(phrase); go('speak'); }}>Show sign <ArrowRight size={14}/></button></div>
      </div>)}
      {filtered.length === 0 && <div className="empty-search wide-empty"><Search size={22}/><strong>No phrases found</strong><span>Try clearing your search or favorites filter.</span></div>}
    </div>
    <div className="content-footnote"><Info size={15}/> This phrasebook is a draft content set. Khmer wording and corresponding KSL forms should be reviewed by the Cambodian Deaf community.</div>
  </>;
}

const DOCS = [
  { id: 'guide', title: 'Quick user guide', type: 'USER GUIDE', description: 'How to use camera preview, phrase selection, and sample demo results.', file: '/docs/user-guide.md', icon: BookOpen, size: '2 min read' },
  { id: 'research', title: 'Research & validation notes', type: 'TECHNICAL NOTE', description: 'Signer-independent evaluation, testing practices, and responsible claims.', file: '/docs/research-notes.md', icon: Activity, size: '3 min read' },
  { id: 'architecture', title: 'Architecture & data notes', type: 'SYSTEM OVERVIEW', description: 'Current modules, the phrase data contract, and the planned recognition pipeline.', file: '/docs/architecture.md', icon: Cloud, size: '4 min read' },
  { id: 'privacy', title: 'Privacy & consent', type: 'TRUST & SAFETY', description: 'Principles for camera handling, video collection, consent, and retention.', file: null, icon: ShieldCheck, size: 'Coming next' },
];

function DocumentsPage({ notify }) {
  const [activeDoc, setActiveDoc] = useState(null);
  return <>
    <PageHeading eyebrow="HELP CENTER" title="A little help, always close." description="Guides and project notes are designed to travel with the app, even when you are offline." action={<div className="offline-mini"><span/> LOCAL RESOURCES</div>} />
    <div className="docs-intro"><div className="docs-intro-icon"><FileText size={23}/></div><div><h2>Knowledge, without the connection.</h2><p>When the offline package is complete, these resources can be opened directly from your device. No account or cloud login is needed for the core guides.</p></div></div>
    <div className="documents-grid">
      {DOCS.map((doc) => { const Icon = doc.icon; return <article className="document-card" key={doc.id}><div className="document-card-top"><div className="document-icon"><Icon size={20}/></div><span className="doc-type">{doc.type}</span></div><h3>{doc.title}</h3><p>{doc.description}</p><div className="document-card-bottom"><span>{doc.size}</span>{doc.file ? <a href={doc.file} target="_blank" rel="noreferrer" className="doc-open">Open guide <ExternalLink size={14}/></a> : <button className="doc-open muted" onClick={() => notify('This document will be added to the next prototype package.')}>Coming soon</button>}</div></article>; })}
    </div>
    <div className="docs-tip"><div className="docs-tip-icon"><LockKeyhole size={17}/></div><div><strong>Keep sensitive recordings private.</strong><p>Only collect or share sign-language videos with informed consent and clear permission for training, testing, or demonstration use.</p></div></div>
    <div className="docs-download-row"><div><strong>Need the project notes?</strong><span>Open the included source documentation from the project folder.</span></div><a href="/docs/research-notes.md" target="_blank" rel="noreferrer" className="btn btn-outline"><FileDown size={16}/> Open research notes</a></div>
  </>;
}

function SettingsPage({ online, largeText, setLargeText, highContrast, setHighContrast, notify }) {
  const [cameraReady, setCameraReady] = useState('Not checked');
  const [cacheState, setCacheState] = useState('Checking…');
  const mediaSummary = getMediaReadinessSummary();
  const mediaReady = mediaSummary.withSignVideo === mediaSummary.total
    && mediaSummary.withAudio === mediaSummary.total;

  useEffect(() => {
    let active = true;
    if ('caches' in window) {
      caches.keys()
        .then((keys) => {
          const appCaches = keys.filter((key) => key.startsWith('signbridge'));
          if (active) setCacheState(appCaches.length ? `${appCaches.length} app-shell cache group${appCaches.length > 1 ? 's' : ''} found` : 'No cached app shell found yet');
        })
        .catch(() => active && setCacheState('Unavailable'));
    } else setCacheState('Not supported by this browser');
    return () => { active = false; };
  }, []);

  const checkCamera = async () => {
    try {
      const stream = await startCameraStream();
      stopCameraStream(stream);
      setCameraReady('Permission available');
    } catch (error) {
      setCameraReady(error.code === 'CAMERA_PERMISSION_DENIED'
        ? 'Permission not granted'
        : error.code === 'CAMERA_UNSUPPORTED'
          ? 'Unavailable in this browser'
          : 'Camera could not start');
    }
  };

  const refreshApp = async () => {
    if ('serviceWorker' in navigator) {
      try {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((registration) => registration.update()));
        notify('Checked for app-shell updates. Reload after an update is installed.');
      } catch {
        notify('The update check failed. Confirm you are online and try again.');
      }
    } else notify('Service workers are not supported in this browser.');
  };

  return <>
    <PageHeading eyebrow="YOUR EXPERIENCE" title="Make it work for you." description="Accessibility, privacy, and device readiness for SignBridge." />
    <div className="settings-layout">
      <section className="panel-card settings-card"><div className="settings-section-heading"><div className="settings-section-icon"><Sun size={19}/></div><div><h3>Accessibility</h3><p>Adjust the interface for comfortable use.</p></div></div>
        <SettingRow title="Larger text" description="Increase text size across the interface. Saved on this device." enabled={largeText} onChange={setLargeText}/>
        <SettingRow title="Higher contrast" description="Strengthen borders and text contrast. Saved on this device." enabled={highContrast} onChange={setHighContrast}/>
      </section>
      <section className="panel-card settings-card"><div className="settings-section-heading"><div className="settings-section-icon mint-bg"><ShieldCheck size={19}/></div><div><h3>Privacy & device</h3><p>Understand what stays on this device.</p></div></div>
        <div className="device-row"><div><strong>Internet connection</strong><span>{online ? 'Connected to the internet' : 'Currently using offline mode'}</span></div><span className={`device-value ${online ? 'ok' : ''}`}>{online ? 'Online' : 'Offline'}</span></div>
        <div className="device-row"><div><strong>Local cache</strong><span>App-shell resources cached by this browser, not the full model/media package</span></div><span className="device-value">{cacheState}</span></div>
        <div className="device-row"><div><strong>Phrase media package</strong><span>{mediaSummary.withSignVideo} of {mediaSummary.total} sign videos · {mediaSummary.withAudio} Khmer audio clips</span></div><span className={`device-value ${mediaReady ? 'ok' : ''}`}>{mediaReady ? 'Ready' : 'Incomplete'}</span></div>
        <div className="device-row"><div><strong>Phrase catalogue</strong><span>Draft data · {mediaSummary.reviewed} of {mediaSummary.total} phrases community reviewed · {PHRASE_DATA_VERSION}</span></div><span className="device-value">Draft</span></div>
        <div className="device-row"><div><strong>Camera permission</strong><span>Used only when you open Sign to Khmer</span></div><button type="button" className="text-action compact" onClick={checkCamera}>Check access <ArrowRight size={14}/></button></div>
        {cameraReady !== 'Not checked' && <div className="device-feedback"><Info size={14}/>{cameraReady}</div>}
        <div className="privacy-explainer"><LockKeyhole size={16}/><p>This prototype does not send camera frames to a remote service. Full offline use is not available yet: approved media is missing, and the ASL PoC must be opened and used online before it can work offline.</p></div>
      </section>
      <section className="panel-card settings-card"><div className="settings-section-heading"><div className="settings-section-icon lavender-bg"><RefreshCw size={19}/></div><div><h3>App updates</h3><p>Check the installed app shell for updates while online.</p></div></div><div className="update-row"><div><strong>SignBridge prototype</strong><span>Version 0.1.0 · Early access</span></div><button type="button" className="btn btn-outline" onClick={refreshApp}><RefreshCw size={15}/> Check updates</button></div></section>
    </div>
  </>;
}

function SettingRow({ title, description, enabled, onChange }) {
  return <div className="setting-row"><div><strong>{title}</strong><span>{description}</span></div><button type="button" className={`toggle-switch ${enabled ? 'enabled' : ''}`} role="switch" aria-checked={enabled} aria-label={`${title}: ${enabled ? 'on' : 'off'}`} onClick={() => onChange(!enabled)}><span/></button></div>;
}

export default App;
