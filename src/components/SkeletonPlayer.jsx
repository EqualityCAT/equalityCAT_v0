import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { clipBounds, fitTransform, frameIndexAt, frameLines, headCircle } from '../utils/skeleton.js';

const SPEEDS = [0.5, 0.75, 1];
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Plays one lexicon clip as a 2D skeleton on a canvas. Landmarks only, never the source video. */
export function SkeletonPlayer({ clip, label }) {
  const canvasRef = useRef(null);
  const [playing, setPlaying] = useState(() => !reducedMotion());
  const [speed, setSpeed] = useState(1);
  const [frame, setFrame] = useState(0);
  const clock = useRef({ start: 0, offsetMs: 0 });

  // Draw the current frame.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !clip) return;
    const ctx = canvas.getContext('2d');
    const css = getComputedStyle(canvas);
    const colour = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    const colours = { body: colour('--sk-body', '#29444d'), left: colour('--sk-left', '#0f766e'), right: colour('--sk-right', '#b45309') };
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 300;
    const height = canvas.clientHeight || 300;
    if (canvas.width !== Math.round(width * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const fit = fitTransform(clipBounds(clip), width, height);
    ctx.lineCap = 'round';
    const head = headCircle(clip.pose[frame]);
    if (head) {
      ctx.strokeStyle = colours.body; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(fit.x(head.cx), fit.y(head.cy), head.r * fit.scale, 0, Math.PI * 2); ctx.stroke();
    }
    for (const line of frameLines(clip, frame)) {
      ctx.strokeStyle = colours[line.part];
      ctx.lineWidth = line.part === 'body' ? 5 : 2.5;
      ctx.beginPath(); ctx.moveTo(fit.x(line.from[0]), fit.y(line.from[1])); ctx.lineTo(fit.x(line.to[0]), fit.y(line.to[1])); ctx.stroke();
    }
  }, [clip, frame]);

  // Advance frames while playing.
  useEffect(() => {
    if (!playing || !clip) return undefined;
    let raf = 0;
    clock.current.start = performance.now();
    const tick = (now) => {
      const elapsed = clock.current.offsetMs + (now - clock.current.start) * speed;
      setFrame(frameIndexAt(elapsed, clip.fps, clip.frames, true));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      clock.current.offsetMs += (performance.now() - clock.current.start) * speed;
    };
  }, [playing, speed, clip]);

  // New clip: start from the first frame.
  useEffect(() => { clock.current.offsetMs = 0; setFrame(0); }, [clip]);

  const replay = () => { clock.current.offsetMs = 0; clock.current.start = performance.now(); setFrame(0); setPlaying(true); };

  return <div className="skeleton-player">
    <canvas ref={canvasRef} role="img" aria-label={`Skeleton animation of the ASL sign ${label}`}/>
    <div className="skeleton-controls">
      <button type="button" className="btn btn-outline" onClick={() => setPlaying(!playing)} aria-pressed={playing}>
        {playing ? <><Pause size={15}/> Pause</> : <><Play size={15}/> Play</>}
      </button>
      <button type="button" className="btn btn-outline" onClick={replay}><RotateCcw size={15}/> Replay</button>
      <label className="skeleton-speed">Speed
        <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
          {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
        </select>
      </label>
      <span className="skeleton-frame" aria-hidden="true">{frame + 1} / {clip.frames}</span>
    </div>
  </div>;
}
