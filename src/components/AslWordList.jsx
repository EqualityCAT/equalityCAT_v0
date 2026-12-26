import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, Info, Play, Search, X } from 'lucide-react';
import { AslBadge } from './AslBadge.jsx';
import { filterKhmerLabels, loadKhmerLabels } from '../services/aslLabelService.js';
import { loadLexiconIndex, loadSignClip } from '../services/lexiconService.js';
import { SkeletonPlayer } from './SkeletonPlayer.jsx';

/** Every gloss the ASL PoC model can output, with its draft Khmer meaning. */
export function AslWordList() {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [onlyNotes, setOnlyNotes] = useState(false);
  const [animated, setAnimated] = useState(() => new Set());
  const [aliases, setAliases] = useState({});
  const [shown, setShown] = useState(null); // { entry, clip, error }
  const panelRef = useRef(null);
  const openerRef = useRef(null);
  const shownEntry = shown?.entry;

  // Bring the player into view and move focus to it; on close, return focus to the button that opened it.
  useEffect(() => {
    if (shownEntry) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      panelRef.current?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
      panelRef.current?.focus({ preventScroll: true });
    } else if (openerRef.current) {
      openerRef.current.focus();
      openerRef.current = null;
    }
  }, [shownEntry]);

  useEffect(() => {
    let active = true;
    loadKhmerLabels()
      .then((list) => { if (active) setEntries(list); })
      .catch((err) => { if (active) setError(err?.message || 'Could not load the word list.'); });
    loadLexiconIndex()
      .then((index) => {
        if (!active) return;
        setAnimated(new Set(Object.keys(index.glosses || {})));
        setAliases(index.aliases || {});
      })
      .catch(() => {}); // no lexicon: the list still works, just without animations
    return () => { active = false; };
  }, []);

  const showSign = (entry, opener) => {
    openerRef.current = opener;
    setShown({ entry, clip: null, error: '' });
    loadSignClip(entry.gloss)
      .then((clip) => setShown((cur) => (cur?.entry === entry ? { entry, clip, error: '' } : cur)))
      .catch((err) => setShown((cur) => (cur?.entry === entry ? { entry, clip: null, error: err?.message || 'Could not load the animation.' } : cur)));
  };

  const filtered = useMemo(() => (entries ? filterKhmerLabels(entries, { query, onlyNotes, aliases }) : []), [entries, query, onlyNotes, aliases]);
  const withNotes = useMemo(() => (entries ? entries.filter((entry) => entry.note).length : 0), [entries]);

  return <>
    <div className="page-heading">
      <div><div className="eyebrow">ASL PROOF OF CONCEPT</div><h1>ASL word list</h1><p>Every American Sign Language sign the model can recognise, as an English gloss with a draft Khmer meaning.</p></div>
      <div className="heading-action"><div className="count-chip">{entries ? `${entries.length} SIGNS · EN / KM` : 'LOADING'}</div></div>
    </div>
    <div className="phrasebook-toolbar">
      <div className="search-field phrasebook-search"><Search size={17}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search English or Khmer..." aria-label="Search ASL word list"/></div>
      <div className="toolbar-right"><AslBadge/><button type="button" className={`filter-button ${onlyNotes ? 'active' : ''}`} aria-pressed={onlyNotes} onClick={() => setOnlyNotes(!onlyNotes)}><Info size={15}/> Needs a check <span>{withNotes}</span></button></div>
    </div>
    {error && <div className="inline-error" role="alert"><CircleAlert size={16}/><span>{error}</span></div>}
    {!entries && !error && <p role="status" className="asl-words-status">Loading the word list…</p>}
    {shown && <section ref={panelRef} tabIndex={-1} className="asl-sign-panel" aria-label={`ASL sign: ${shown.entry.gloss}`}>
      <div className="asl-sign-head">
        <div><strong lang="en">{shown.entry.gloss}</strong> <span lang="km">{shown.entry.km}</span><small>ASL PoC · skeleton from WLASL landmarks · not a sign video</small></div>
        <button type="button" className="icon-button" aria-label="Close sign animation" onClick={() => setShown(null)}><X size={18}/></button>
      </div>
      {shown.error && <div className="inline-error" role="alert"><CircleAlert size={16}/><span>{shown.error}</span></div>}
      {!shown.clip && !shown.error && <p role="status" className="asl-words-status">Loading the animation…</p>}
      {shown.clip && <SkeletonPlayer clip={shown.clip} label={shown.entry.gloss}/>}
    </section>}
    {entries && <>
      <p className="asl-words-status" role="status">Showing {filtered.length} of {entries.length}{animated.size > 0 && ` · ${animated.size} with a sign animation`}</p>
      <ol className="asl-words">
        {filtered.map((entry) => <li key={entry.id}>
          <span className="asl-words-id">{entry.id}</span>
          <span className="asl-words-gloss" lang="en">{entry.gloss}</span>
          <span className="asl-words-km" lang="km">{entry.km}</span>
          {entry.note && <small className="asl-words-note">{entry.note}</small>}
          {animated.has(entry.gloss) && <button type="button" className="asl-words-show" onClick={(e) => showSign(entry, e.currentTarget)} aria-label={`Show the ASL sign for ${entry.gloss}`}><Play size={12}/> Show sign</button>}
        </li>)}
      </ol>
      {filtered.length === 0 && <div className="empty-search"><Search size={22}/><strong>No signs found</strong><span>Try another word or clear the filter.</span></div>}
    </>}
    <div className="content-footnote"><Info size={15}/> The Khmer words are a draft translation of the English glosses and have not been reviewed by a fluent Khmer speaker. They are not Cambodian Sign Language. The model was trained on WLASL (academic, non-commercial use only). Sign animations are skeletons rebuilt from WLASL landmarks with the signer's body shape removed; they are dictionary signs and do not show ASL grammar.</div>
  </>;
}
