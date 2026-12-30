import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, CircleAlert, Eraser, FileDown, ShieldCheck, Undo2 } from 'lucide-react';
import { AslBadge } from './AslBadge.jsx';
import { useAslLiveTranscript } from '../hooks/useAslLiveTranscript.js';
import { overlayShapes } from '../utils/landmarkOverlay.js';
import { isCameraSupported, startCameraStream, stopCameraStream } from '../services/cameraService.js';

const PHASE_TEXT = {
  idle: 'Waiting for your hands',
  signing: 'Signing…',
  holding: 'Hands still: move to start the next sign',
};
const STATUS_TEXT = {
  added: 'Added',
  unsure: 'Not sure: try again',
  repeat: 'Same sign held: not repeated',
};
const COLORS = { body: '#9ff5dc', left: '#ffcf6e', right: '#8fc2ff' };
const percent = (p) => `${(p * 100).toFixed(p < 0.1 ? 1 : 0)}%`;

/** Live ASL PoC transcript: camera (or a local test video) -> running English glosses with draft Khmer. */
export function AslLiveTranscript({ sourcePicker }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);
  const [mode, setMode] = useState(null); // null | 'camera' | 'file'
  const [fileUrl, setFileUrl] = useState(null);
  const [cameraError, setCameraError] = useState('');
  const [showLandmarks, setShowLandmarks] = useState(true);
  const showRef = useRef(showLandmarks);
  showRef.current = showLandmarks;

  const draw = useCallback((points) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video?.videoWidth) return;
    if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
    if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!showRef.current) return;
    const { lines, points: dots } = overlayShapes(points, canvas.width, canvas.height);
    ctx.lineWidth = Math.max(2, canvas.width / 240);
    for (const l of lines) {
      ctx.strokeStyle = COLORS[l.part];
      ctx.beginPath(); ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2); ctx.stroke();
    }
    for (const d of dots) {
      ctx.fillStyle = COLORS[d.part];
      ctx.beginPath(); ctx.arc(d.x, d.y, ctx.lineWidth * 1.2, 0, Math.PI * 2); ctx.fill();
    }
  }, []);

  const live = useAslLiveTranscript({ onFrame: draw });
  const { stop: stopLive, finish } = live;

  const stopAll = useCallback(() => {
    stopLive();
    stopCameraStream(streamRef.current);
    streamRef.current = null;
    const video = videoRef.current;
    if (video) { video.pause(); video.srcObject = null; video.removeAttribute('src'); video.load(); }
    canvasRef.current?.getContext('2d')?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    setMode(null);
  }, [stopLive]);

  useEffect(() => () => { stopCameraStream(streamRef.current); streamRef.current = null; }, []);
  useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);

  const startCamera = async () => {
    stopAll();
    setCameraError('');
    if (!isCameraSupported()) {
      setCameraError('Camera access is unavailable. Open this app on HTTPS or localhost and use a supported browser.');
      return;
    }
    try {
      const stream = await startCameraStream();
      streamRef.current = stream;
      const video = videoRef.current;
      video.srcObject = stream;
      await video.play();
      setMode('camera');
      await live.start(video, { timeFrom: 'clock' });
    } catch (error) {
      stopAll();
      setCameraError(error.code === 'CAMERA_PERMISSION_DENIED'
        ? 'Camera permission was blocked. Allow camera access in your browser settings and try again.'
        : 'We could not start the camera. Check that it is connected and not being used by another app.');
    }
  };

  const chooseFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    stopAll();
    setCameraError('');
    const url = URL.createObjectURL(file);
    setFileUrl(url);
    const video = videoRef.current;
    video.src = url;
    video.playbackRate = 0.5; // half speed, so tracking keeps up with (almost) every frame
    video.onended = () => { finish(video.duration * 1000); };
    try {
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = () => reject(new Error('unreadable video'));
      });
      setMode('file');
      // play only once the model and trackers are ready, so the first frames are not missed
      await live.start(video, { timeFrom: 'media', onReady: async () => { await video.play(); video.playbackRate = 0.5; } });
    } catch {
      stopAll();
      setCameraError('This video could not be played in this browser.');
    }
  };

  const { transcript, threshold, status } = live;
  const last = transcript.last;
  const running = status === 'running' || status === 'loading';

  return <section className="camera-card panel-card asl-live">
    <div className="panel-header"><div><div className="panel-title">Live transcript</div><div className="panel-subtitle">Sign one word at a time; lower or pause your hands between signs</div></div><AslBadge/></div>
    {sourcePicker}
    <div className={`camera-stage ${mode ? 'camera-active' : ''}`}>
      <video ref={videoRef} className={`camera-video ${mode ? 'visible' : ''} ${mode === 'file' ? 'upload-preview' : ''}`} playsInline muted aria-label={mode === 'file' ? 'Test video' : 'Camera preview'} />
      <canvas ref={canvasRef} className={`camera-video asl-live-overlay ${mode ? 'visible' : ''} ${mode === 'file' ? 'upload-preview' : ''}`} aria-hidden="true" />
      {!mode && <div className="camera-placeholder"><strong>Your camera preview will appear here</strong><p>Start the camera and sign. Recognised ASL words appear below as running text. Nothing is recorded or uploaded.</p></div>}
    </div>
    {(cameraError || live.error) && <div className="inline-error" role="alert"><CircleAlert size={16}/><span>{cameraError || live.error}</span></div>}
    <div className="camera-actions">
      {mode
        ? <button type="button" className="btn btn-outline" onClick={stopAll}><CameraOff size={17}/> {mode === 'file' ? 'Stop video' : 'Stop camera'}</button>
        : <button type="button" className="btn btn-primary" onClick={startCamera}><Camera size={17}/> Start camera</button>}
      <input ref={fileRef} type="file" accept="video/*" hidden onChange={chooseFile} />
      <button type="button" className="btn btn-outline" onClick={() => fileRef.current?.click()}><FileDown size={17}/> Test with a video file</button>
      <label className="asl-live-toggle"><input type="checkbox" checked={showLandmarks} onChange={(e) => setShowLandmarks(e.target.checked)}/> Show landmarks</label>
    </div>
    <p className="asl-live-state" role="status">
      {status === 'loading' ? 'Loading the ASL model and hand tracking…'
        : running ? `${PHASE_TEXT[live.phase] || ''} · ${live.fps} frames/s tracked${mode === 'file' ? ' · test video at half speed' : ''}`
          : 'Stopped'}
    </p>
    {threshold === null && status === 'running' && <div className="inline-error" role="alert"><CircleAlert size={16}/><span>No confidence threshold found (policy.json), so no words are added. Guesses are still shown below.</span></div>}

    <div className="asl-live-panel" aria-label="ASL transcript">
      <div className="asl-live-heading"><span className="result-label">ASL POC TRANSCRIPT (ENGLISH GLOSSES)</span>
        <div className="asl-live-buttons">
          <button type="button" className="btn btn-outline" onClick={live.undo} disabled={!transcript.words.length}><Undo2 size={15}/> Undo</button>
          <button type="button" className="btn btn-outline" onClick={live.clear} disabled={!transcript.words.length && !last}><Eraser size={15}/> Clear</button>
        </div>
      </div>
      <ol className="asl-live-words" aria-live="polite">
        {transcript.words.length === 0 && <li className="asl-live-empty">No words yet</li>}
        {transcript.words.map((w, i) => <li key={`${i}-${w.gloss}`}><span lang="en">{w.gloss.toUpperCase()}</span>{w.km && <small lang="km">{w.km}</small>}</li>)}
      </ol>
      {last && <div className="asl-live-last">
        <span className={`asl-live-verdict ${last.status}`}>{STATUS_TEXT[last.status]}</span>
        <ol className="asl-alternatives" aria-label="Top 3 guesses for the last sign">
          {last.top.map((r) => <li key={r.gloss}><span><span lang="en">{r.gloss}</span>{r.km && <> · <span lang="km">{r.km}</span></>}</span><small>{percent(r.prob)}</small></li>)}
        </ol>
      </div>}
      <p className="asl-live-note">
        {threshold !== null && <>A word is added when the model's score for its top guess is at least {percent(threshold)} (chosen on WLASL validation clips). </>}
        Scores are not calibrated confidence. ASL only, not Cambodian Sign Language; Khmer words are draft translations.
      </p>
    </div>
    <div className="camera-footnote"><ShieldCheck size={14}/> Video frames stay in this browser and are dropped after tracking. Nothing is saved or sent to a server.</div>
  </section>;
}
