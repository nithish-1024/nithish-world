import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CHARACTER_ROSTER,
  CREATOR_PROFILE,
  CURIOSITY_CONTRAPTIONS,
  EDUCATION_MILESTONES,
  FAST_TRAVEL_TARGETS,
  VERIFIED_PROJECTS,
  ZONE_NAVIGATION_ORDER,
} from './data/portfolio';
import { ValleySoundscape } from './audio/soundscape';
import type {
  ActiveMechanismUIState,
  CharacterId,
  LandmarkId,
  ProjectedMarker,
  RelayPromptState,
  WorldCallbacks,
  WorldEngineController,
  ZoneId,
} from './world/contracts';
import { ValleyWorldEngine } from './world/engine';

type QuickIndexSection = 'projects' | 'curiosity' | 'study' | 'connect';

const CHARACTER_ORDER: readonly CharacterId[] = ['boy', 'moth', 'mouse'] as const;

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<WorldEngineController | null>(null);
  const soundscape = useMemo(() => new ValleySoundscape(), []);

  const [worldReady, setWorldReady] = useState(false);
  const [entranceVisible, setEntranceVisible] = useState(true);
  const [walkHintVisible, setWalkHintVisible] = useState(true);

  const [muted, setMuted] = useState(() => soundscape.isMuted());
  const [paused, setPaused] = useState(false);

  const [currentZone, setCurrentZone] = useState<ZoneId>('love');
  const [activeCharacter, setActiveCharacter] = useState<CharacterId>('boy');
  const [activeMechanism, setActiveMechanism] = useState<ActiveMechanismUIState | null>(null);
  const [notesPopoverOpen, setNotesPopoverOpen] = useState(false);

  const [quickIndexOpen, setQuickIndexOpen] = useState(false);
  const [quickIndexTab, setQuickIndexTab] = useState<QuickIndexSection>('projects');

  const [markers, setMarkers] = useState<ProjectedMarker[]>([]);
  const [nearestSpot, setNearestSpot] = useState<ProjectedMarker | null>(null);
  const [relayPrompt, setRelayPrompt] = useState<RelayPromptState | null>(null);

  // Mount Three.js Valley World Engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const callbacks: WorldCallbacks = {
      onReady: () => setWorldReady(true),
      onFirstMove: () => setWalkHintVisible(false),
      onZoneChange: (zone) => setCurrentZone(zone),
      onCharacterChange: (charId) => setActiveCharacter(charId),
      onMechanismChange: (mech) => {
        setActiveMechanism((prev) => {
          if (prev?.id !== mech?.id) {
            setNotesPopoverOpen(false);
          }
          return mech;
        });
      },
      onMarkersUpdate: (nextMarkers, nextNearest, nextRelay) => {
        setMarkers(nextMarkers);
        setNearestSpot(nextNearest);
        setRelayPrompt(nextRelay);
      },
    };

    const engine = new ValleyWorldEngine(canvas, callbacks, soundscape);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [soundscape]);

  // Auto-dissolve warm sketchbook entrance within ~2.3s once world is ready
  useEffect(() => {
    if (!worldReady || !entranceVisible) return;
    const timer = window.setTimeout(() => {
      setEntranceVisible(false);
    }, 2300);
    return () => window.clearTimeout(timer);
  }, [worldReady, entranceVisible]);

  // Entrance keyboard skip & opt-in modal Escape handling (1/2/3 & mechanism Escape live cleanly in engine.ts)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (entranceVisible && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        soundscape.unlock();
        engineRef.current?.completeEntranceImmediately();
        setEntranceVisible(false);
        return;
      }

      if (e.key === 'Escape') {
        if (quickIndexOpen) {
          e.stopPropagation();
          setQuickIndexOpen(false);
        } else if (notesPopoverOpen) {
          e.stopPropagation();
          setNotesPopoverOpen(false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [entranceVisible, quickIndexOpen, notesPopoverOpen, soundscape]);

  const handleStepIntoValley = () => {
    soundscape.unlock();
    engineRef.current?.completeEntranceImmediately();
    setEntranceVisible(false);
  };

  const handleWordmarkClick = () => {
    soundscape.unlock();
    setQuickIndexOpen(false);
    setNotesPopoverOpen(false);
    if (activeMechanism) {
      engineRef.current?.closeMechanism();
    } else {
      engineRef.current?.flyToZone('love');
    }
  };

  const handleFlyToZone = (zoneId: ZoneId) => {
    soundscape.unlock();
    setQuickIndexOpen(false);
    setNotesPopoverOpen(false);
    if (activeMechanism) {
      engineRef.current?.closeMechanism();
    }
    engineRef.current?.flyToZone(zoneId);
  };

  const handleOpenMechanismFromUI = (id: LandmarkId) => {
    soundscape.unlock();
    setQuickIndexOpen(false);
    setNotesPopoverOpen(false);
    engineRef.current?.openMechanism(id);
  };

  const handleSwitchCharacter = (id: CharacterId, summonNearCurrent = false) => {
    soundscape.unlock();
    engineRef.current?.switchCharacter(id, summonNearCurrent ? { summonNearCurrent: true } : undefined);
  };

  const handleToggleMute = () => {
    const next = soundscape.toggleMute();
    setMuted(next);
  };

  const handleTogglePause = () => {
    const next = !paused;
    setPaused(next);
    soundscape.setPaused(next);
    engineRef.current?.setPaused(next);
  };

  const bindDpad = (dx: number, dy: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      soundscape.unlock();
      setWalkHintVisible(false);
      engineRef.current?.setDpadInput(dx, dy);
    },
    onPointerUp: () => engineRef.current?.setDpadInput(0, 0),
    onPointerLeave: () => engineRef.current?.setDpadInput(0, 0),
    onPointerCancel: () => engineRef.current?.setDpadInput(0, 0),
  });

  const bindFlightPedal = (vertical: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      soundscape.unlock();
      setWalkHintVisible(false);
      engineRef.current?.setVerticalFlightInput(vertical);
    },
    onPointerUp: () => engineRef.current?.setVerticalFlightInput(0),
    onPointerLeave: () => engineRef.current?.setVerticalFlightInput(0),
    onPointerCancel: () => engineRef.current?.setVerticalFlightInput(0),
  });

  const activeCharInfo = CHARACTER_ROSTER[activeCharacter];
  const currentZoneInfo = FAST_TRAVEL_TARGETS[currentZone];

  return (
    <div className="world-viewport">
      <canvas
        ref={canvasRef}
        className="world-canvas"
        aria-label="Nithish — The Winding Village 3D Interactive Portfolio Valley"
      />

      {/* Subtle cold-press archival paper texture overlay */}
      <div className="paper-grain-overlay" aria-hidden="true" />

      {/* Projected Diegetic World Medallion Tags (hidden during active mechanism framing or index scan) */}
      <div className="diegetic-layer" aria-hidden={Boolean(activeMechanism || quickIndexOpen)}>
        {markers.map((m) =>
          m.visible && !entranceVisible && !activeMechanism && !quickIndexOpen ? (
            <button
              key={m.id}
              type="button"
              className={`world-medallion-tag ${m.nearPlayer ? 'is-near' : ''}`}
              style={{
                transform: `translate3d(${m.screenX.toFixed(1)}px, ${m.screenY.toFixed(1)}px, 0) translate(-50%, -100%)`,
              }}
              onClick={() => handleOpenMechanismFromUI(m.id)}
            >
              <span className="medallion-dot" />
              <span>{m.label}</span>
              {m.aerialOnly && <span className="medallion-mode-chip">Moth</span>}
              {m.mouseOnly && <span className="medallion-mode-chip">Mouse</span>}
              {m.nearPlayer && <kbd className="key-cap">E</kbd>}
            </button>
          ) : null
        )}
      </div>

      {/* Minimal World-Integrated Top Chrome */}
      <header className="top-chrome">
        <div className="brand-cluster">
          <button
            type="button"
            className="wordmark-btn"
            onClick={handleWordmarkClick}
            title="Nithish — Return to LOVE · The Winding Village"
          >
            {CREATOR_PROFILE.name}
          </button>
          {!entranceVisible && (
            <span className="live-zone-badge" aria-live="polite">
              {currentZoneInfo.label}
            </span>
          )}
        </div>

        <nav className="top-controls" aria-label="Valley fast-travel and world controls">
          {/* Direct 3D Fast-Travel Pills: Projects · Curiosity · Study · Connect */}
          <div className="zone-nav-pill" role="group" aria-label="Fast-travel to 3D zones">
            {ZONE_NAVIGATION_ORDER.map((zoneId, idx) => {
              const target = FAST_TRAVEL_TARGETS[zoneId];
              const isActive = currentZone === zoneId && !quickIndexOpen;
              return (
                <React.Fragment key={zoneId}>
                  {idx > 0 && (
                    <span className="index-sep" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <button
                    type="button"
                    className={`zone-nav-link ${isActive ? 'is-active' : ''}`}
                    onClick={() => handleFlyToZone(zoneId)}
                    title={`Glide to ${target.label}`}
                  >
                    {target.navLabel}
                  </button>
                </React.Fragment>
              );
            })}
          </div>

          {/* Keyboard-accessible shortcut to focus MediaForge 3D Workshop */}
          <button
            type="button"
            className="sr-focus-pill"
            onClick={() => handleOpenMechanismFromUI('mediaforge')}
          >
            Inspect MediaForge 3D Foundry
          </button>

          {/* Discreet Recruiter / Keyboard Quick Index Button */}
          <button
            type="button"
            className={`index-trigger-btn ${quickIndexOpen ? 'is-active' : ''}`}
            onClick={() => {
              soundscape.unlock();
              setQuickIndexOpen((prev) => !prev);
            }}
            aria-label="Toggle Quick Index for fast project and link scan"
            title="Quick Index — Fast scan of projects, study & links"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="8" y1="6" x2="21" y2="6" />
              <line x1="8" y1="12" x2="21" y2="12" />
              <line x1="8" y1="18" x2="21" y2="18" />
              <circle cx="3.5" cy="6" r="1" fill="currentColor" />
              <circle cx="3.5" cy="12" r="1" fill="currentColor" />
              <circle cx="3.5" cy="18" r="1" fill="currentColor" />
            </svg>
            <span className="index-trigger-label">Quick Index</span>
          </button>

          <button
            type="button"
            className="circle-icon-btn"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute valley soundscape' : 'Mute valley soundscape'}
            title={muted ? 'Unmute soundscape' : 'Mute soundscape'}
          >
            {muted ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            )}
          </button>

          <button
            type="button"
            className="circle-icon-btn"
            onClick={handleTogglePause}
            aria-label={paused ? 'Resume world' : 'Pause world'}
            title={paused ? 'Resume world' : 'Pause world'}
          >
            {paused ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <polygon points="6 4 20 12 6 20 6 4" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="9" y1="5" x2="9" y2="19" />
                <line x1="15" y1="5" x2="15" y2="19" />
              </svg>
            )}
          </button>
        </nav>
      </header>

      {/* Solo Character Switcher HUD (`1 · Boy`, `2 · Moth`, `3 · Mouse`) */}
      {!entranceVisible && !quickIndexOpen && (
        <aside
          className={`char-hud-dock ${activeMechanism ? 'is-inspecting' : ''}`}
          aria-label="Solo character perspective switcher"
        >
          <div className="char-pill-cluster" role="group" aria-label="Choose active character">
            {CHARACTER_ORDER.map((charId) => {
              const desc = CHARACTER_ROSTER[charId];
              const isSelected = activeCharacter === charId;
              return (
                <button
                  key={charId}
                  type="button"
                  className={`char-switch-pill ${isSelected ? 'is-active' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => handleSwitchCharacter(charId, Boolean(activeMechanism))}
                  title={`${desc.name} — ${desc.modeBadge}`}
                >
                  <kbd className="char-key-cap">{desc.keyShortcut}</kbd>
                  <span className="char-pill-copy">
                    <span className="char-short-name">{desc.shortName}</span>
                    <span className="char-mode-badge">{desc.modeBadge}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {!activeMechanism && (
            <p className="char-control-hint" aria-live="polite">
              {walkHintVisible
                ? `${activeCharInfo.controlHint} · Drag to look`
                : activeCharInfo.controlHint}
            </p>
          )}
        </aside>
      )}

      {/* In-World Pass-the-Key Relay Prompt OR Nearby Mechanism Gentle Invitation */}
      {!entranceVisible && !activeMechanism && !quickIndexOpen && (relayPrompt || nearestSpot) && (
        <div className="nearby-prompt-wrap">
          {relayPrompt ? (
            <button
              type="button"
              className="nearby-prompt-btn is-relay"
              onClick={() => {
                soundscape.playMechanismCue('relay-key-pass');
                handleSwitchCharacter(relayPrompt.targetCharacter);
              }}
            >
              <span className="nearby-eyebrow">Pass the Brass Key · Relay</span>
              <span className="nearby-title">
                {relayPrompt.characterName} — <em>{relayPrompt.label}</em>
              </span>
            </button>
          ) : nearestSpot ? (
            <button
              type="button"
              className="nearby-prompt-btn"
              onClick={() => handleOpenMechanismFromUI(nearestSpot.id)}
            >
              <span className="nearby-eyebrow">
                {nearestSpot.aerialOnly
                  ? 'Aerial Cliff Perch · 2 · Moth'
                  : nearestSpot.mouseOnly
                    ? '0.45m Foundation Arch · 3 · Mouse'
                    : FAST_TRAVEL_TARGETS[nearestSpot.zone].navLabel}
              </span>
              <span className="nearby-title">
                {nearestSpot.label} — <em>Press E or click to operate</em>
              </span>
            </button>
          ) : null}
        </div>
      )}

      {/* COMPACT TACTILE ACTION BAR — ZERO Side-Panel Info Articles on `E` */}
      {activeMechanism && !quickIndexOpen && (
        <section
          className="tactile-action-wrap"
          aria-live="polite"
          aria-label={activeMechanism.title}
        >
          {/* Opt-In Compact Field Notes & Links Popover — ONLY shown when visitor explicitly clicks `Notes & GitHub ↗` */}
          {notesPopoverOpen && (
            <div className="specs-popover" role="region" aria-label={`${activeMechanism.title} engineering notes`}>
              <div className="specs-popover-head">
                <div>
                  <p className="specs-kicker">
                    {activeMechanism.specs?.domain ?? CREATOR_PROFILE.institution}
                  </p>
                  <h3 className="specs-heading">
                    {activeMechanism.specs?.codename ?? activeMechanism.title}
                  </h3>
                </div>
                <button
                  type="button"
                  className="specs-close-btn"
                  onClick={() => setNotesPopoverOpen(false)}
                  aria-label="Close engineering notes"
                >
                  Close
                </button>
              </div>

              {activeMechanism.specs ? (
                <>
                  <p className="specs-body">{activeMechanism.specs.verifiedSummary}</p>
                  <div className="specs-honest-strip">
                    <strong>Honest Boundary:</strong> {activeMechanism.specs.honestBoundary}
                  </div>
                  <div className="specs-footer">
                    <div className="tag-row">
                      {activeMechanism.specs.tags.map((tag) => (
                        <span key={tag} className="craft-tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                    <div className="specs-links">
                      {activeMechanism.specs.links.map((lnk) => (
                        <a
                          key={lnk.label}
                          href={lnk.href}
                          target="_blank"
                          rel="noreferrer"
                          className="verified-ext-link"
                        >
                          {lnk.label} ↗
                        </a>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="specs-footer">
                  <p className="specs-body">{CREATOR_PROFILE.focus}</p>
                  <div className="specs-links">
                    <a
                      href={CREATOR_PROFILE.githubUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="verified-ext-link"
                    >
                      {CREATOR_PROFILE.githubDisplay} ↗
                    </a>
                    <a
                      href={CREATOR_PROFILE.linkedinUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="verified-ext-link"
                    >
                      {CREATOR_PROFILE.linkedinDisplay} ↗
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Bottom-Floating Translucent Tactile Action Bar (keeps >85% of live 3D mechanism unobstructed) */}
          <div className="tactile-action-bar">
            <div className="action-bar-head">
              <div className="action-title-group">
                <span className="action-eyebrow">{activeMechanism.eyebrow}</span>
                <h2 className="action-title">{activeMechanism.title}</h2>
                {activeMechanism.hasMouseDoor && activeCharacter !== 'mouse' && (
                  <button
                    type="button"
                    className="perspective-hint-chip"
                    onClick={() => handleSwitchCharacter('mouse', true)}
                    title="Switch to 3 · Mouse to inspect the 0.45m foundation doorway"
                  >
                    0.45m Mouse-Door · Switch to Mouse
                  </button>
                )}
                {activeMechanism.requiresMothFlight && activeCharacter !== 'moth' && (
                  <button
                    type="button"
                    className="perspective-hint-chip"
                    onClick={() => handleSwitchCharacter('moth', true)}
                    title="Switch to 2 · Moth for aerial cliff flight"
                  >
                    Aerial Perch · Switch to Moth
                  </button>
                )}
              </div>

              <div className="action-meta-controls">
                <button
                  type="button"
                  className={`notes-toggle-pill ${notesPopoverOpen ? 'is-open' : ''}`}
                  onClick={() => setNotesPopoverOpen((prev) => !prev)}
                >
                  Notes &amp; GitHub ↗
                </button>
                <button
                  type="button"
                  className="esc-trail-pill"
                  onClick={() => {
                    setNotesPopoverOpen(false);
                    engineRef.current?.closeMechanism();
                  }}
                >
                  <span>Back to trail</span>
                  <kbd className="key-cap">Esc</kbd>
                </button>
              </div>
            </div>

            <p key={activeMechanism.liveStatusLine} className="action-live-whisper">
              {activeMechanism.liveStatusLine}
            </p>

            <div className="action-pills-row" role="group" aria-label="Physical 3D mechanism controls">
              {activeMechanism.actions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  className={`physical-action-pill ${action.active ? 'is-active' : ''}`}
                  onClick={() => {
                    soundscape.unlock();
                    engineRef.current?.triggerMechanismAction(activeMechanism.id, action.id);
                  }}
                >
                  <kbd className="action-key-cap">{action.shortcutKey}</kbd>
                  <span>{action.label}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Subtle Bottom-Right Touch / Pointer D-Pad + Moth Flight Altitude Pedals */}
      {!entranceVisible && !activeMechanism && !quickIndexOpen && (
        <div className="dpad-dock" aria-label="Directional movement controls">
          {activeCharacter === 'moth' && (
            <div className="flight-pedal-col" role="group" aria-label="Moth flight altitude controls">
              <button
                type="button"
                className="flight-pedal-btn"
                aria-label="Ascend in flight (Space)"
                title="Hold to ascend (Space / R)"
                {...bindFlightPedal(1)}
              >
                <span>Up</span>
              </button>
              <button
                type="button"
                className="flight-pedal-btn"
                aria-label="Swoop downward (Shift)"
                title="Hold to swoop down (Shift / C)"
                {...bindFlightPedal(-1)}
              >
                <span>Down</span>
              </button>
            </div>
          )}

          <div className="dpad-cluster">
            <button
              type="button"
              className="dpad-btn dpad-up"
              aria-label="Move forward"
              {...bindDpad(0, 1)}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="18 15 12 9 6 15" />
              </svg>
            </button>
            <div className="dpad-row">
              <button
                type="button"
                className="dpad-btn"
                aria-label="Move left"
                {...bindDpad(-1, 0)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <button
                type="button"
                className="dpad-btn"
                aria-label="Move backward"
                {...bindDpad(0, -1)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
              <button
                type="button"
                className="dpad-btn"
                aria-label="Move right"
                {...bindDpad(1, 0)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Discreet Opt-In Quick Index Dialog (ONLY opened when clicking top-right `Quick Index`) */}
      {quickIndexOpen && (
        <div
          className="quick-index-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQuickIndexOpen(false);
          }}
        >
          <div className="quick-index-dialog" role="dialog" aria-modal="true" aria-label="Nithish Quick Index">
            <div className="quick-index-header">
              <div>
                <p className="specs-kicker">{CREATOR_PROFILE.regionBanner}</p>
                <h2 className="quick-index-title">
                  {CREATOR_PROFILE.fullName} — <span className="quick-index-role">{CREATOR_PROFILE.role}</span>
                </h2>
              </div>
              <button
                type="button"
                className="esc-trail-pill"
                onClick={() => setQuickIndexOpen(false)}
              >
                <span>Return to 3D World</span>
                <kbd className="key-cap">Esc</kbd>
              </button>
            </div>

            <div className="quick-index-tabs" role="tablist" aria-label="Portfolio sections">
              {(
                [
                  { id: 'projects', label: 'Projects (6)' },
                  { id: 'curiosity', label: 'Curiosity (4)' },
                  { id: 'study', label: 'Study (3)' },
                  { id: 'connect', label: 'Connect & Links' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={quickIndexTab === tab.id}
                  className={`quick-tab-btn ${quickIndexTab === tab.id ? 'is-active' : ''}`}
                  onClick={() => setQuickIndexTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="quick-index-body">
              {quickIndexTab === 'projects' && (
                <div className="index-card-list">
                  {VERIFIED_PROJECTS.map((proj) => (
                    <article key={proj.id} className="index-entry-card">
                      <div className="index-entry-head">
                        <div className="index-entry-title-wrap">
                          <span className="index-num">{proj.number}</span>
                          <div>
                            <h3 className="index-entry-title">
                              {proj.title} <span className="index-codename">· {proj.codename}</span>
                            </h3>
                            <p className="index-sub">{proj.valleyMechanism}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="jump-3d-btn"
                          onClick={() => handleOpenMechanismFromUI(proj.id)}
                        >
                          Operate in 3D ↗
                        </button>
                      </div>

                      <p className="index-summary">{proj.verifiedSummary}</p>
                      <div className="specs-honest-strip">
                        <strong>Honest Boundary:</strong> {proj.honestLimitations}
                      </div>

                      <div className="specs-footer">
                        <div className="tag-row">
                          {proj.tags.map((tag) => (
                            <span key={tag} className="craft-tag">
                              {tag}
                            </span>
                          ))}
                        </div>
                        <a
                          href={proj.githubUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="verified-ext-link"
                        >
                          GitHub · nithish-1024 ↗
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {quickIndexTab === 'curiosity' && (
                <div className="index-card-list">
                  {CURIOSITY_CONTRAPTIONS.map((item) => (
                    <article key={item.id} className="index-entry-card">
                      <div className="index-entry-head">
                        <div>
                          <p className="specs-kicker">{item.eyebrow}</p>
                          <h3 className="index-entry-title">{item.title}</h3>
                          <p className="index-sub">{item.observationPrinciple}</p>
                        </div>
                        <button
                          type="button"
                          className="jump-3d-btn"
                          onClick={() => handleOpenMechanismFromUI(item.id)}
                        >
                          Test in 3D ↗
                        </button>
                      </div>
                      <p className="index-summary">{item.honestNote}</p>
                    </article>
                  ))}
                </div>
              )}

              {quickIndexTab === 'study' && (
                <div className="index-card-list">
                  {EDUCATION_MILESTONES.map((edu) => (
                    <article key={edu.id} className="index-entry-card">
                      <div className="index-entry-head">
                        <div>
                          <p className="specs-kicker">{edu.orderLabel}</p>
                          <h3 className="index-entry-title">{edu.institution}</h3>
                          <p className="index-sub">
                            {edu.program}
                            {edu.periodLabel ? (
                              <>
                                {' · '}
                                <strong>{edu.periodLabel}</strong>
                              </>
                            ) : null}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="jump-3d-btn"
                          onClick={() => handleOpenMechanismFromUI(edu.id)}
                        >
                          Visit Pavilion ↗
                        </button>
                      </div>
                      <p className="index-summary">
                        {edu.pavilionFeature} — {edu.verifiedNote}
                      </p>
                    </article>
                  ))}
                </div>
              )}

              {quickIndexTab === 'connect' && (
                <div className="index-card-list">
                  <article className="index-entry-card">
                    <p className="specs-kicker">Verified Direct Profiles</p>
                    <h3 className="index-entry-title">{CREATOR_PROFILE.fullName}</h3>
                    <p className="index-summary">{CREATOR_PROFILE.focus}</p>

                    <div className="connect-slot-grid">
                      {CREATOR_PROFILE.connectLinks.map((slot) => (
                        <div key={slot.label} className="connect-slot-card">
                          <span className="slot-label">{slot.label}</span>
                          {'href' in slot && slot.href ? (
                            <a
                              href={slot.href}
                              target="_blank"
                              rel="noreferrer"
                              className="verified-ext-link"
                            >
                              {slot.value} ↗
                            </a>
                          ) : (
                            <span className="slot-value">{slot.value}</span>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="connect-lakeside-cta">
                      <span>{CREATOR_PROFILE.connectWhisper}</span>
                      <button
                        type="button"
                        className="jump-3d-btn"
                        onClick={() => handleOpenMechanismFromUI('lakeside-bridge')}
                      >
                        Glide to Pastel Dusk Lakeside ↗
                      </button>
                    </div>
                  </article>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Paused Status Pill */}
      {paused && !entranceVisible && (
        <div className="paused-pill" role="status">
          Valley paused · Click play in the top corner to resume
        </div>
      )}

      {/* < 5s Warm Sketchbook Entrance Veil */}
      <div
        className={`entrance-veil ${entranceVisible ? 'is-shown' : 'is-dissolved'}`}
        aria-hidden={!entranceVisible}
      >
        <div className="entrance-inner">
          <p className="entrance-kicker">{CREATOR_PROFILE.regionBanner}</p>
          <h1 className="entrance-title">{CREATOR_PROFILE.name}</h1>
          <p className="entrance-sub">{CREATOR_PROFILE.welcomeTagline}</p>
          <button
            type="button"
            className="entrance-enter-btn"
            onClick={handleStepIntoValley}
          >
            {worldReady ? 'Step into the valley' : 'Painting the valley…'}
          </button>
        </div>
      </div>
    </div>
  );
};
