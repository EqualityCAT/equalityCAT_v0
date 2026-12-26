import React from 'react';
import { Check, Info, Volume2, X } from 'lucide-react';
import { AslBadge } from './AslBadge.jsx';
import { speak } from '../services/ttsService.js';

const percent = (prob) => (prob < 0.01 ? '<1%' : `${Math.round(prob * 100)}%`);

export function AslResultCard({ result, onClose, notify }) {
  const [best, ...others] = result.top5;
  const say = async (gloss) => {
    try {
      await speak(gloss);
    } catch {
      notify('No English device voice is available in this browser.');
    }
  };

  return <section className="result-card" aria-live="polite">
    <div className="result-topline"><div className="result-title"><span className="result-check"><Check size={17}/></span><div><strong>Best guesses for this sign</strong><small>American Sign Language · English gloss · not Cambodian Sign Language</small></div></div><div className="asl-result-tools"><AslBadge/><button type="button" className="icon-button" aria-label="Close ASL result" onClick={onClose}><X size={18}/></button></div></div>
    <div className="result-message"><span className="result-label">TOP GUESS</span><div className="khmer-large" lang="en">{best.gloss}</div>{best.km && <div className="result-english"><span lang="km">{best.km}</span> · Khmer meaning of the English gloss (draft, not reviewed)</div>}<div className="result-english">Model score {percent(best.prob)}</div></div>
    <ol className="asl-alternatives" start={2} aria-label="Other guesses">{others.map((item) => <li key={item.gloss}><span><span lang="en">{item.gloss}</span>{item.km && <> · <span lang="km">{item.km}</span></>}</span><small>{percent(item.prob)}</small><button type="button" className="icon-button" aria-label={`Speak ${item.gloss}`} onClick={() => say(item.gloss)}><Volume2 size={16}/></button></li>)}</ol>
    <div className="result-actions"><button type="button" className="btn btn-primary" onClick={() => say(best.gloss)}><Volume2 size={16}/> Speak “{best.gloss}”</button></div>
    <div className="result-meta"><span><Info size={14}/> The model always guesses, even when it is wrong. Scores are not a calibrated confidence. Khmer words translate the English gloss; they are not Cambodian Sign Language. Uses your device's voice; offline availability depends on your device.</span></div>
  </section>;
}
