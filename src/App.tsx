import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { CloudSun, Flag, Home, Play, RotateCcw, Settings2 } from 'lucide-react';
import type { TouchInputPatch } from './components/TouchControls';
import { ApexGameEngine } from './game/engine';

const CampaignModal = lazy(() =>
  import('./components/CampaignModal').then((m) => ({ default: m.CampaignModal }))
);
const FinishOverlay = lazy(() =>
  import('./components/FinishOverlay').then((m) => ({ default: m.FinishOverlay }))
);
const OpeningOverlay = lazy(() =>
  import('./components/OpeningOverlay').then((m) => ({ default: m.OpeningOverlay }))
);
const RaceHUD = lazy(() =>
  import('./components/RaceHUD').then((m) => ({ default: m.RaceHUD }))
);
const SetupModal = lazy(() =>
  import('./components/SetupModal').then((m) => ({ default: m.SetupModal }))
);
const TeamGarageModal = lazy(() =>
  import('./components/TeamGarageModal').then((m) => ({ default: m.TeamGarageModal }))
);
const TouchControls = lazy(() =>
  import('./components/TouchControls').then((m) => ({ default: m.TouchControls }))
);
import {
  advanceCampaignRound,
  applyRaceResultToCampaign,
  CAMPAIGN_CALENDAR,
  clearCampaignState,
  createDefaultCampaignState,
  loadBestLaps,
  loadCampaignState,
  loadControlSettings,
  loadRaceConfig,
  loadTrainingLabUnlocked,
  saveCampaignState,
  saveControlSettings,
  saveRaceConfig,
  saveTrainingLabUnlocked,
} from './game/storage';
import { getTrackById } from './game/tracks';
import {
  AIDifficulty,
  CampaignState,
  ControlSettings,
  RaceConfig,
  RaceLengthOption,
  SessionMode,
  TelemetrySnapshot,
  TireCompound,
  WeatherPreset,
} from './game/types';
import { WEATHER_OPTIONS } from './game/weather';

const WEATHER_ORDER: WeatherPreset[] = ['golden', 'clear', 'overcast', 'rain'];

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApexGameEngine | null>(null);

  const [settings, setSettings] = useState<ControlSettings>(() => loadControlSettings());
  const [raceConfig, setRaceConfig] = useState<RaceConfig>(() => loadRaceConfig());
  const raceConfigRef = useRef<RaceConfig>(raceConfig);
  const [campaign, setCampaign] = useState<CampaignState | null>(() => loadCampaignState());
  const campaignRef = useRef<CampaignState | null>(campaign);
  const lastProcessedFinishRef = useRef<string | null>(null);

  const [bestLaps, setBestLaps] = useState<Record<string, number>>(() => loadBestLaps());
  const [trainingLabUnlocked, setTrainingLabUnlocked] = useState<boolean>(() =>
    loadTrainingLabUnlocked()
  );
  const trainingLabUnlockedRef = useRef<boolean>(trainingLabUnlocked);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [trackOutline, setTrackOutline] = useState<Array<{ x: number; z: number }>>([]);
  const [setupOpen, setSetupOpen] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [campaignOpen, setCampaignOpen] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    const detect = () => {
      const coarse =
        typeof window !== 'undefined' &&
        (window.matchMedia?.('(pointer: coarse)').matches ||
          'ontouchstart' in window ||
          (navigator?.maxTouchPoints ?? 0) > 0);
      setIsTouchDevice(Boolean(coarse));
    };
    detect();
    window.addEventListener('resize', detect);
    return () => window.removeEventListener('resize', detect);
  }, []);

  useEffect(() => {
    trainingLabUnlockedRef.current = trainingLabUnlocked;
  }, [trainingLabUnlocked]);

  useEffect(() => {
    raceConfigRef.current = raceConfig;
  }, [raceConfig]);

  useEffect(() => {
    campaignRef.current = campaign;
  }, [campaign]);

  // Mount Three.js engine once inside isolated ref container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = new ApexGameEngine(
      mount,
      settings,
      raceConfig,
      (snap) => {
        setTelemetry(snap);
      }
    );
    engineRef.current = engine;
    setTrackOutline(engine.getTrackOutline());

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Intentionally mounted once so UI updates never tear down WebGL
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically record finished Practice, Qualifying & Grand Prix results into Campaign state
  useEffect(() => {
    if (!telemetry || telemetry.phase !== 'finished') {
      lastProcessedFinishRef.current = null;
      return;
    }
    const cfg = raceConfigRef.current;
    const camp = campaignRef.current;
    if (!camp || typeof cfg.campaignRoundIndex !== 'number') return;

    const mode = telemetry.sessionMode ?? cfg.sessionMode ?? 'race';
    const key = `${cfg.campaignRoundIndex}-${mode}-${telemetry.standings.length}`;
    if (lastProcessedFinishRef.current === key) return;
    lastProcessedFinishRef.current = key;

    if (mode === 'practice') {
      const updated: CampaignState = { ...camp, practiceDone: true };
      saveCampaignState(updated);
      setCampaign(updated);
    } else if (mode === 'qualifying') {
      const gridIds = telemetry.standings.map((s) => s.id);
      const bestMap: Record<string, number> = {};
      telemetry.standings.forEach((s) => {
        if (s.bestLap > 0) bestMap[s.id] = s.bestLap;
      });
      const pEntry = telemetry.standings.find((s) => s.isPlayer);
      const updated: CampaignState = {
        ...camp,
        qualifyingDone: true,
        qualifyingGrid: gridIds,
        qualifyingBestLaps: bestMap,
        playerGridPos: pEntry ? pEntry.position : null,
      };
      saveCampaignState(updated);
      setCampaign(updated);
    } else if (mode === 'race') {
      const updated = applyRaceResultToCampaign(camp, telemetry.standings);
      setCampaign(updated);
    }
  }, [telemetry]);

  const handleSaveSettings = useCallback((next: ControlSettings) => {
    setSettings(next);
    saveControlSettings(next);
    engineRef.current?.updateSettings(next);
  }, []);

  const handleUnlockTrainingLab = useCallback(() => {
    saveTrainingLabUnlocked(true);
    trainingLabUnlockedRef.current = true;
    setTrainingLabUnlocked(true);
  }, []);

  const handleLockTrainingLab = useCallback(() => {
    saveTrainingLabUnlocked(false);
    trainingLabUnlockedRef.current = false;
    setTrainingLabUnlocked(false);
    if (
      raceConfigRef.current.trackId === 'proving_ground' ||
      raceConfigRef.current.isTestingGround
    ) {
      const safeCfg: RaceConfig = {
        ...raceConfigRef.current,
        trackId: 'monza',
        isTestingGround: false,
        sessionMode: 'race',
      };
      raceConfigRef.current = safeCfg;
      setRaceConfig(safeCfg);
      saveRaceConfig(safeCfg);
      engineRef.current?.updateRaceConfig(safeCfg);
      setTrackOutline(engineRef.current?.getTrackOutline() ?? []);
    }
  }, []);

  const handleChangeConfig = useCallback((next: RaceConfig) => {
    const lockedLab =
      !trainingLabUnlockedRef.current &&
      (next.trackId === 'proving_ground' || Boolean(next.isTestingGround));
    const cleanNext: RaceConfig = {
      ...next,
      trackId: lockedLab ? 'monza' : next.trackId,
      isTestingGround: lockedLab ? false : next.isTestingGround,
      customLivery: undefined,
      p2CustomLivery: undefined,
    };
    raceConfigRef.current = cleanNext;
    setRaceConfig(cleanNext);
    saveRaceConfig(cleanNext);
    if (engineRef.current) {
      engineRef.current.updateRaceConfig(cleanNext);
      setTrackOutline(engineRef.current.getTrackOutline());
    }
  }, []);

  const handleChangeWeather = useCallback((preset: WeatherPreset) => {
    const nextCfg: RaceConfig = { ...raceConfigRef.current, weather: preset };
    raceConfigRef.current = nextCfg;
    setRaceConfig(nextCfg);
    saveRaceConfig(nextCfg);
    engineRef.current?.setWeather(preset);
  }, []);

  const handleCycleWeather = useCallback(() => {
    const cur = raceConfigRef.current.weather ?? 'golden';
    const idx = WEATHER_ORDER.indexOf(cur);
    const nextPreset = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
    handleChangeWeather(nextPreset);
  }, [handleChangeWeather]);

  const handleStartRace = useCallback(async (sessionOverride?: SessionMode) => {
    setSetupOpen(false);
    setGarageOpen(false);
    setCampaignOpen(false);
    const base = raceConfigRef.current;
    const nextCfg: RaceConfig = base.twoPlayer
      ? (await import('./game/multiplayerMode')).prepareMultiplayerConfig(base)
      : (await import('./game/raceMode')).prepareRaceLaunch(base, sessionOverride).config;
    raceConfigRef.current = nextCfg;
    setRaceConfig(nextCfg);
    saveRaceConfig(nextCfg);
    engineRef.current?.updateRaceConfig(nextCfg);
    engineRef.current?.startRace();
    setTrackOutline(engineRef.current?.getTrackOutline() ?? []);
  }, []);

  const handleStartTimeTrial = useCallback(async () => {
    setSetupOpen(false);
    setGarageOpen(false);
    setCampaignOpen(false);
    const nextCfg: RaceConfig = {
      ...raceConfigRef.current,
      isTestingGround: false,
      twoPlayer: false,
      sessionMode: 'time_trial',
      campaignRoundIndex: undefined,
      laps: 0,
      fiaRules: true,
    };
    raceConfigRef.current = nextCfg;
    setRaceConfig(nextCfg);
    saveRaceConfig(nextCfg);
    await engineRef.current?.startTimeTrial();
    setTrackOutline(engineRef.current?.getTrackOutline() ?? []);
  }, []);

  const handleStartCampaignSession = useCallback(
    async (sessionMode: SessionMode, overrideCampaign?: CampaignState) => {
      const camp = overrideCampaign ?? campaignRef.current;
      if (!camp) return;
      const { prepareCampaignLaunch } = await import('./game/campaignMode');
      const campMode =
        sessionMode === 'practice' || sessionMode === 'qualifying' ? sessionMode : 'race';
      const nextCfg = prepareCampaignLaunch(raceConfigRef.current, camp, campMode);
      if (!nextCfg) return;

      setSetupOpen(false);
      setGarageOpen(false);
      setCampaignOpen(false);

      raceConfigRef.current = nextCfg;
      setRaceConfig(nextCfg);
      saveRaceConfig(nextCfg);
      engineRef.current?.updateRaceConfig(nextCfg);
      engineRef.current?.startRace();
      setTrackOutline(engineRef.current?.getTrackOutline() ?? []);
    },
    []
  );

  const handleStartNewCampaign = useCallback(
    (
      teamId: string,
      driverIndex: 0 | 1,
      aiDifficulty: AIDifficulty,
      raceLaps: RaceLengthOption
    ) => {
      const created = createDefaultCampaignState(
        teamId,
        driverIndex,
        aiDifficulty,
        raceLaps
      );
      saveCampaignState(created);
      setCampaign(created);
      campaignRef.current = created;
      handleChangeConfig({
        ...raceConfigRef.current,
        teamId,
        driverIndex,
        aiDifficulty,
        laps: raceLaps,
        twoPlayer: false,
      });
    },
    [handleChangeConfig]
  );

  const handleAdvanceRound = useCallback(() => {
    const camp = campaignRef.current;
    if (!camp) return;
    const nextCamp = advanceCampaignRound(camp);
    setCampaign(nextCamp);
    campaignRef.current = nextCamp;
  }, []);

  const handleResetCampaign = useCallback(() => {
    clearCampaignState();
    setCampaign(null);
    campaignRef.current = null;
  }, []);

  const handleStartTestingGround = useCallback(async () => {
    if (!trainingLabUnlockedRef.current) return;
    setSetupOpen(false);
    setGarageOpen(false);
    setCampaignOpen(false);
    const nextCfg: RaceConfig = {
      ...raceConfigRef.current,
      trackId: 'proving_ground',
      isTestingGround: true,
      sessionMode: 'testing',
      campaignRoundIndex: undefined,
    };
    raceConfigRef.current = nextCfg;
    setRaceConfig(nextCfg);
    saveRaceConfig(nextCfg);
    await engineRef.current?.startTestingGround();
    setTrackOutline(engineRef.current?.getTrackOutline() ?? []);
  }, []);

  const handleRepairLabCar = useCallback(() => {
    engineRef.current?.repairLabCar();
  }, []);

  const handleReturnOpening = useCallback(() => {
    setSetupOpen(false);
    setGarageOpen(false);
    setBestLaps(loadBestLaps());
    const nextCfg: RaceConfig = {
      ...raceConfigRef.current,
      isTestingGround: false,
      campaignRoundIndex: undefined,
    };
    raceConfigRef.current = nextCfg;
    setRaceConfig(nextCfg);
    saveRaceConfig(nextCfg);
    engineRef.current?.returnToOpening();
    setTrackOutline(engineRef.current?.getTrackOutline() ?? []);
  }, []);

  const handleFinishSessionEarly = useCallback(() => {
    engineRef.current?.finishSessionEarly();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCamera();
  }, []);

  const handleSelectNextTire = useCallback((c: TireCompound) => {
    engineRef.current?.setNextPitTire(c);
  }, []);

  const handleTogglePit = useCallback(() => {
    engineRef.current?.togglePitLimiter();
  }, []);

  const handleCycleCameraP2 = useCallback(() => {
    engineRef.current?.cycleCameraP2();
  }, []);

  const handleSelectNextTireP2 = useCallback((c: TireCompound) => {
    engineRef.current?.setNextPitTireP2(c);
  }, []);

  const handleTogglePitP2 = useCallback(() => {
    engineRef.current?.togglePitLimiterP2();
  }, []);

  const handleRequestPit = useCallback((playerNum: 1 | 2 = 1) => {
    engineRef.current?.requestPitEntry(playerNum);
  }, []);

  const handleTeleportHighSpeedTest = useCallback(() => {
    engineRef.current?.teleportToHighSpeedTest();
  }, []);

  const handleToggleShowroomCam = useCallback(() => {
    engineRef.current?.setCameraMode(
      telemetry?.cameraMode === 'showroom' ? 'tpp_near' : 'showroom'
    );
  }, [telemetry?.cameraMode]);

  const handleToggleFreeCam = useCallback(() => {
    engineRef.current?.toggleFreeCam();
  }, []);

  const handleListeningChange = useCallback((listening: boolean) => {
    engineRef.current?.setListeningForKey(listening);
  }, []);

  const handleTouchInput = useCallback((patch: TouchInputPatch) => {
    engineRef.current?.setTouchInput(patch);
  }, []);

  const phase = telemetry?.phase ?? 'opening';
  const isTestingSession =
    phase === 'testing' || Boolean(raceConfig.isTestingGround);
  const currentTrack = getTrackById(
    isTestingSession ? 'proving_ground' : raceConfig.trackId
  );
  const activeWeather: WeatherPreset = raceConfig.weather ?? 'golden';
  const activeSessionMode: SessionMode = isTestingSession
    ? 'testing'
    : (telemetry?.sessionMode ?? raceConfig.sessionMode ?? 'race');
  const isCampaignSession = typeof raceConfig.campaignRoundIndex === 'number';

  // Determine contextual next CTA on FinishOverlay
  let proceedLabel: string | undefined;
  let onProceedNext: (() => void) | undefined;
  if (phase === 'finished' && telemetry) {
    if (isCampaignSession && campaign) {
      if (activeSessionMode === 'practice') {
        proceedLabel = 'Start Qualifying';
        onProceedNext = () => handleStartCampaignSession('qualifying', campaign);
      } else if (activeSessionMode === 'qualifying') {
        const pEntry = telemetry.standings.find((s) => s.isPlayer);
        proceedLabel = `Start Grand Prix (P${pEntry?.position ?? 12})`;
        onProceedNext = () => {
          const gridIds = telemetry.standings.map((s) => s.id);
          const nextCamp: CampaignState = {
            ...campaign,
            qualifyingDone: true,
            qualifyingGrid: gridIds,
            playerGridPos: pEntry?.position ?? null,
          };
          saveCampaignState(nextCamp);
          setCampaign(nextCamp);
          campaignRef.current = nextCamp;
          handleStartCampaignSession('race', nextCamp);
        };
      } else if (!campaign.seasonComplete) {
        proceedLabel = 'Next Round';
        onProceedNext = () => {
          const nextCamp = advanceCampaignRound(campaign);
          setCampaign(nextCamp);
          campaignRef.current = nextCamp;
          handleReturnOpening();
          setCampaignOpen(true);
        };
      } else {
        proceedLabel = 'View Champion';
        onProceedNext = () => {
          handleReturnOpening();
          setCampaignOpen(true);
        };
      }
    } else if (activeSessionMode === 'qualifying') {
      const pEntry = telemetry.standings.find((s) => s.isPlayer);
      proceedLabel = `Start Grand Prix (P${pEntry?.position ?? 12})`;
      onProceedNext = () => {
        const gridIds = telemetry.standings.map((s) => s.id);
        const nextCfg: RaceConfig = {
          ...raceConfigRef.current,
          sessionMode: 'race',
          customGridOrder: gridIds,
          laps: raceConfigRef.current.laps === 0 ? 5 : raceConfigRef.current.laps,
        };
        raceConfigRef.current = nextCfg;
        setRaceConfig(nextCfg);
        saveRaceConfig(nextCfg);
        engineRef.current?.updateRaceConfig(nextCfg);
        engineRef.current?.startRace();
      };
    } else if (activeSessionMode === 'practice') {
      proceedLabel = 'Start Qualifying';
      onProceedNext = () => handleStartRace('qualifying');
    }
  }

  const showTouchControls =
    !telemetry?.twoPlayer &&
    (phase === 'countdown' || phase === 'racing' || phase === 'testing') &&
    (settings.touchControls === 'on' ||
      (settings.touchControls !== 'off' && isTouchDevice));

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0a0c0f]">
      {/* Isolated Full-Viewport WebGL Mount */}
      <div ref={canvasMountRef} className="fixed inset-0 h-full w-full" />

      <Suspense fallback={null}>
        {/* Opening Screen — layered live over the 3D starting grid */}
        {phase === 'opening' && (
          <OpeningOverlay
            raceConfig={raceConfig}
            bestLaps={bestLaps}
            campaign={campaign}
            onChangeConfig={handleChangeConfig}
            onStartRace={handleStartRace}
            onStartTimeTrial={handleStartTimeTrial}
            onStartTestingGround={handleStartTestingGround}
            trainingLabUnlocked={trainingLabUnlocked}
            onOpenCampaign={() => setCampaignOpen(true)}
            onOpenSetup={() => setSetupOpen(true)}
            onOpenGarage={() => setGarageOpen(true)}
            onChangeWeather={handleChangeWeather}
          />
        )}

        {/* Active Race / Countdown / Practice / Qualifying / Testing Ground HUD */}
        {telemetry &&
          (phase === 'countdown' || phase === 'racing' || phase === 'testing') && (
            <RaceHUD
              telemetry={telemetry}
              trackOutline={trackOutline}
              settings={settings}
              onCycleCamera={handleCycleCamera}
              onTogglePause={handleTogglePause}
              onOpenSetup={() => setSetupOpen(true)}
              onSelectNextTire={handleSelectNextTire}
              onTogglePit={handleTogglePit}
              onTeleportHighSpeedTest={handleTeleportHighSpeedTest}
              onToggleShowroomCam={handleToggleShowroomCam}
              onToggleFreeCam={handleToggleFreeCam}
              onCycleWeather={handleCycleWeather}
              onCycleCameraP2={handleCycleCameraP2}
              onSelectNextTireP2={handleSelectNextTireP2}
              onTogglePitP2={handleTogglePitP2}
              onRequestPit={handleRequestPit}
              onFinishSession={handleFinishSessionEarly}
              onRepairLabCar={handleRepairLabCar}
            />
          )}

        {/* Responsive Multi-Touch Overlay for Phones/Tablets */}
        {telemetry && showTouchControls && (
          <TouchControls
            drsActive={telemetry.drsActive}
            ersActive={telemetry.ersActive}
            pitActive={telemetry.pitLimiter || telemetry.pitRequested}
            onInput={handleTouchInput}
            onCycleCamera={handleCycleCamera}
            onRequestPit={() => handleRequestPit(1)}
          />
        )}

        {/* Pause Overlay with Live Weather Switcher */}
        {phase === 'paused' && (
          <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/72 p-4">
            <div className="w-full max-w-md rounded-sm border border-white/15 bg-[#0b0e14] p-6 text-zinc-100 shadow-2xl">
              <div className="mb-5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#e10600]">
                  {currentTrack.name} ·{' '}
                  {activeSessionMode === 'qualifying'
                    ? 'Qualifying'
                    : activeSessionMode === 'practice'
                      ? 'Practice'
                      : activeSessionMode === 'testing'
                        ? 'Testing Ground'
                        : 'Grand Prix'}
                </div>
                <h2 className="font-display text-3xl font-bold uppercase tracking-wide text-white">
                  Session Paused
                </h2>
              </div>

              <div className="mb-5 rounded-sm border border-white/10 bg-white/[0.025] p-3">
                <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  <CloudSun className="h-3.5 w-3.5 text-amber-400" />
                  <span>Live Weather</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {WEATHER_OPTIONS.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => handleChangeWeather(w.id)}
                      className={`rounded-sm border py-1.5 text-[10px] font-bold uppercase tracking-wide transition ${
                        activeWeather === w.id
                          ? 'border-amber-400 bg-amber-500/20 text-white'
                          : 'border-white/10 text-zinc-400 hover:border-white/30'
                      }`}
                    >
                      {w.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="flex items-center justify-center gap-2 rounded-sm bg-[#e10600] py-2.5 text-xs font-bold uppercase tracking-[0.16em] text-white transition hover:bg-[#ff1e14]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Resume</span>
                </button>
                {(activeSessionMode === 'practice' ||
                  activeSessionMode === 'qualifying') && (
                  <button
                    type="button"
                    onClick={handleFinishSessionEarly}
                    className="flex items-center justify-center gap-2 rounded-sm border border-amber-400/50 bg-amber-500/15 py-2 text-xs font-bold uppercase tracking-[0.14em] text-amber-100 transition hover:bg-amber-500/25"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>Finish & Classify</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSetupOpen(true)}
                  className="flex items-center justify-center gap-2 rounded-sm border border-white/15 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-200 transition hover:border-white/35"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span>Setup & Controls</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    isTestingSession
                      ? handleStartTestingGround()
                      : isCampaignSession
                        ? handleStartCampaignSession(activeSessionMode)
                        : handleStartRace(activeSessionMode)
                  }
                  className="flex items-center justify-center gap-2 rounded-sm border border-white/15 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-200 transition hover:border-white/35"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Restart Session</span>
                </button>
                <button
                  type="button"
                  onClick={handleReturnOpening}
                  className="flex items-center justify-center gap-2 rounded-sm border border-white/10 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400 transition hover:border-white/30 hover:text-white"
                >
                  <Home className="h-3.5 w-3.5" />
                  <span>Return to Menu</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Race / Qualifying / Practice Finish Classification */}
        {phase === 'finished' && telemetry && (
          <FinishOverlay
            standings={telemetry.standings}
            lapHistory={telemetry.lapHistory}
            trackName={currentTrack.name}
            sessionMode={activeSessionMode}
            isCampaign={isCampaignSession}
            campaignRound={telemetry.campaignRound}
            campaignTotalRounds={telemetry.campaignTotalRounds}
            onRestart={() =>
              isCampaignSession
                ? handleStartCampaignSession(activeSessionMode)
                : handleStartRace(activeSessionMode)
            }
            onReturnOpening={handleReturnOpening}
            onProceedNext={onProceedNext}
            proceedLabel={proceedLabel}
            onOpenCampaign={() => {
              handleReturnOpening();
              setCampaignOpen(true);
            }}
          />
        )}

        {/* Campaign Championship Modal */}
        {campaignOpen && (
          <CampaignModal
            campaign={campaign}
            defaultTeamId={raceConfig.teamId}
            defaultDriverIndex={raceConfig.driverIndex}
            onStartNewCampaign={handleStartNewCampaign}
            onLaunchSession={(mode) => handleStartCampaignSession(mode)}
            onAdvanceRound={handleAdvanceRound}
            onResetCampaign={handleResetCampaign}
            onClose={() => setCampaignOpen(false)}
          />
        )}

        {/* Setup Modal */}
        {setupOpen && (
          <SetupModal
            settings={settings}
            onSave={handleSaveSettings}
            onClose={() => setSetupOpen(false)}
            onListeningChange={handleListeningChange}
            weather={activeWeather}
            onChangeWeather={handleChangeWeather}
            trainingLabUnlocked={trainingLabUnlocked}
            onUnlockTrainingLab={handleUnlockTrainingLab}
            onLockTrainingLab={handleLockTrainingLab}
          />
        )}

        {/* Team Garage Spotlight Drawer */}
        {garageOpen && (
          <TeamGarageModal
            raceConfig={raceConfig}
            onSelect={handleChangeConfig}
            onClose={() => setGarageOpen(false)}
          />
        )}
      </Suspense>
    </div>
  );
}
