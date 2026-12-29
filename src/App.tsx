import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { LoadingScreen } from './components/LoadingScreen';
import type { TouchInputPatch } from './components/TouchControls';
import { ApexGameEngine, type LoadingState } from './game/engine';
import { useUINavigation } from './hooks/useUINavigation';

const CampaignModal = lazy(() =>
  import('./components/CampaignModal').then((m) => ({ default: m.CampaignModal }))
);
const FinishOverlay = lazy(() =>
  import('./components/FinishOverlay').then((m) => ({ default: m.FinishOverlay }))
);
const OpeningOverlay = lazy(() =>
  import('./components/OpeningOverlay').then((m) => ({ default: m.OpeningOverlay }))
);
const PauseMenu = lazy(() =>
  import('./components/PauseMenu').then((m) => ({ default: m.PauseMenu }))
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
  clearCampaignState,
  completeCampaignPracticeDay,
  completeCampaignQualifying,
  createDefaultCampaignState,
  getCurrentCampaignStage,
  loadBestLaps,
  loadCampaignState,
  loadControlSettings,
  loadRaceConfig,
  loadTrainingLabUnlocked,
  PRACTICE_DAYS_PER_WEEKEND,
  PRACTICE_LAPS_PER_DAY,
  saveCampaignState,
  saveControlSettings,
  saveRaceConfig,
  saveTrainingLabUnlocked,
} from './game/storage';
import { getTrackById } from './game/tracks';
import {
  AIDifficulty,
  AppChunk,
  CampaignState,
  ControlSettings,
  FastTelemetry,
  RaceConfig,
  RaceLengthOption,
  SessionMode,
  TelemetrySnapshot,
  TireCompound,
  WeatherPreset,
} from './game/types';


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
  const [loadingState, setLoadingState] = useState<LoadingState>({
    active: true,
    progress: 6,
    label: 'Starting Redline GP...',
  });
  const [activeChunk, setActiveChunk] = useState<AppChunk>('HOME');
  const fastTelemetryHandlerRef = useRef<((t: FastTelemetry) => void) | null>(null);
  const registerFastTelemetry = useCallback((fn: ((t: FastTelemetry) => void) | null) => {
    fastTelemetryHandlerRef.current = fn;
  }, []);
  const setupListeningRef = useRef(false);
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

  // Tell engine when a modal window is open so Escape closes the window instead of pausing underneath
  useEffect(() => {
    engineRef.current?.setModalOpen(setupOpen || garageOpen || campaignOpen);
  }, [setupOpen, garageOpen, campaignOpen]);

  // Global Escape key: close topmost open modal window like clicking the X button
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' || e.repeat) return;
      if (setupListeningRef.current) return;
      if (setupOpen) {
        e.preventDefault();
        setSetupOpen(false);
      } else if (garageOpen) {
        e.preventDefault();
        setGarageOpen(false);
        setActiveChunk('HOME');
        void engineRef.current?.returnToOpening();
      } else if (campaignOpen) {
        e.preventDefault();
        setCampaignOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setupOpen, garageOpen, campaignOpen]);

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
        if (snap.phase === 'finished') {
          setActiveChunk('RESULTS');
        }
      },
      (loadState) => {
        setLoadingState(loadState);
      },
      (fast) => {
        fastTelemetryHandlerRef.current?.(fast);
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

  // Automatically record finished Practice (5 laps compulsory x 5 days), Qualifying & Grand Prix results
  useEffect(() => {
    if (!telemetry || telemetry.phase !== 'finished') {
      lastProcessedFinishRef.current = null;
      return;
    }
    const cfg = raceConfigRef.current;
    const camp = campaignRef.current;
    if (!camp || typeof cfg.campaignRoundIndex !== 'number') return;

    const mode = telemetry.sessionMode ?? cfg.sessionMode ?? 'race';
    const expectedStage = getCurrentCampaignStage(camp);
    if (expectedStage === 'complete' || mode !== expectedStage) return;

    const pDays = camp.practiceDaysCompleted ?? 0;
    const key = `${cfg.campaignRoundIndex}-${mode}-d${pDays}-${telemetry.standings.length}`;
    if (lastProcessedFinishRef.current === key) return;

    if (mode === 'practice') {
      const pEntry = telemetry.standings.find((s) => s.isPlayer);
      const completedAllLaps =
        Boolean(pEntry?.finished) || telemetry.lap >= PRACTICE_LAPS_PER_DAY;
      if (!completedAllLaps) return;
      lastProcessedFinishRef.current = key;
      const updated = completeCampaignPracticeDay(camp);
      campaignRef.current = updated;
      setCampaign(updated);
    } else if (mode === 'qualifying') {
      lastProcessedFinishRef.current = key;
      const updated = completeCampaignQualifying(camp, telemetry.standings);
      campaignRef.current = updated;
      setCampaign(updated);
    } else if (mode === 'race') {
      lastProcessedFinishRef.current = key;
      const updated = applyRaceResultToCampaign(camp, telemetry.standings);
      campaignRef.current = updated;
      setCampaign(updated);
    }
  }, [telemetry]);

  const handleSaveSettings = useCallback((next: ControlSettings) => {
    setSettings(next);
    saveControlSettings(next);
    engineRef.current?.updateSettings(next);
  }, []);

  const handleChangeCameraMode = useCallback((mode: ControlSettings['defaultCamera']) => {
    setSettings((prev) => {
      const next = { ...prev, defaultCamera: mode };
      saveControlSettings(next);
      engineRef.current?.updateSettings(next);
      return next;
    });
    engineRef.current?.setCameraMode(mode);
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
    setActiveChunk('RACE_MODE');
    await engineRef.current?.startRace();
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
      fiaRules: raceConfigRef.current.fiaRules,
    };
    raceConfigRef.current = nextCfg;
    setRaceConfig(nextCfg);
    saveRaceConfig(nextCfg);
    setActiveChunk('RACE_MODE');
    await engineRef.current?.startTimeTrial();
    setTrackOutline(engineRef.current?.getTrackOutline() ?? []);
  }, []);

  const handleStartSaltFlatsJump = useCallback(async () => {
    setSetupOpen(false);
    setGarageOpen(false);
    setCampaignOpen(false);
    const nextCfg: RaceConfig = {
      ...raceConfigRef.current,
      trackId: 'salt_flats_jump',
      isTestingGround: false,
      twoPlayer: false,
      sessionMode: 'time_trial',
      campaignRoundIndex: undefined,
      laps: 0,
      fiaRules: false,
    };
    raceConfigRef.current = nextCfg;
    setRaceConfig(nextCfg);
    saveRaceConfig(nextCfg);
    engineRef.current?.updateRaceConfig(nextCfg);
    setActiveChunk('RACE_MODE');
    await engineRef.current?.startTimeTrial();
    setTrackOutline(engineRef.current?.getTrackOutline() ?? []);
  }, []);

  const handleResetTimeTrialLap = useCallback(() => {
    engineRef.current?.resetTimeTrialLap();
  }, []);


  const handleStartCampaignSession = useCallback(
    async (requestedMode?: SessionMode, overrideCampaign?: CampaignState) => {
      const camp = overrideCampaign ?? campaignRef.current;
      if (!camp) return;
      const legalStage = getCurrentCampaignStage(camp);
      if (legalStage === 'complete') return;
      // Ignore any attempt to jump out of the mandatory 7-day sequence
      if (
        requestedMode &&
        requestedMode !== legalStage &&
        (requestedMode === 'practice' || requestedMode === 'qualifying' || requestedMode === 'race')
      ) {
        return;
      }
      const { prepareCampaignLaunch } = await import('./game/campaignMode');
      const nextCfg = prepareCampaignLaunch(raceConfigRef.current, camp, legalStage);
      if (!nextCfg) return;

      setSetupOpen(false);
      setGarageOpen(false);
      setCampaignOpen(false);

      raceConfigRef.current = nextCfg;
      setRaceConfig(nextCfg);
      saveRaceConfig(nextCfg);
      engineRef.current?.updateRaceConfig(nextCfg);
      setActiveChunk('RACE_MODE');
      await engineRef.current?.startRace();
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
    setActiveChunk('TEST_TRACK');
    await engineRef.current?.startTestingGround();
    setTrackOutline(engineRef.current?.getTrackOutline() ?? []);
  }, []);

  const handleRepairLabCar = useCallback(() => {
    engineRef.current?.repairLabCar();
  }, []);

  const handleOpenGarage = useCallback(async () => {
    setSetupOpen(false);
    setCampaignOpen(false);
    setActiveChunk('GARAGE');
    setGarageOpen(true);
    await engineRef.current?.enterGarage();
  }, []);

  const handleCloseGarage = useCallback(async () => {
    setGarageOpen(false);
    setActiveChunk('HOME');
    await engineRef.current?.returnToOpening();
  }, []);

  const handleReturnOpening = useCallback(async () => {
    setSetupOpen(false);
    setGarageOpen(false);
    setBestLaps(loadBestLaps());
    const nextCfg: RaceConfig = {
      ...raceConfigRef.current,
      trackId:
        raceConfigRef.current.trackId === 'salt_flats_jump'
          ? 'monza'
          : raceConfigRef.current.trackId,
      isTestingGround: false,
      campaignRoundIndex: undefined,
    };
    raceConfigRef.current = nextCfg;
    setRaceConfig(nextCfg);
    saveRaceConfig(nextCfg);
    setActiveChunk('HOME');
    await engineRef.current?.returnToOpening();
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
    setupListeningRef.current = listening;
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
      const nextStage = getCurrentCampaignStage(campaign);
      if (activeSessionMode === 'practice') {
        const doneDays = campaign.practiceDaysCompleted ?? 0;
        if (nextStage === 'practice' && doneDays < PRACTICE_DAYS_PER_WEEKEND) {
          const nextDay = doneDays + 1;
          proceedLabel = `Practice Day ${nextDay} (${PRACTICE_LAPS_PER_DAY} Laps)`;
          onProceedNext = () => handleStartCampaignSession('practice', campaign);
        } else {
          proceedLabel = 'Start Qualifying (Day 6)';
          onProceedNext = () => handleStartCampaignSession('qualifying', campaign);
        }
      } else if (activeSessionMode === 'qualifying') {
        const pEntry = telemetry.standings.find((s) => s.isPlayer);
        proceedLabel = `Start Grand Prix (Day 7 · P${pEntry?.position ?? 12})`;
        onProceedNext = () => {
          const latestCamp = campaignRef.current ?? campaign;
          const ensured = latestCamp.qualifyingDone
            ? latestCamp
            : completeCampaignQualifying(latestCamp, telemetry.standings);
          campaignRef.current = ensured;
          setCampaign(ensured);
          handleStartCampaignSession('race', ensured);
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

  const uiNavActive =
    !loadingState.active &&
    (phase === 'opening' ||
      phase === 'paused' ||
      phase === 'finished' ||
      setupOpen ||
      garageOpen ||
      campaignOpen);

  const uiScopeKey = `${activeChunk}:${phase}:${setupOpen ? 'S' : ''}:${garageOpen ? 'G' : ''}:${campaignOpen ? 'C' : ''}`;

  useUINavigation({
    active: uiNavActive,
    suspendKeysRef: setupListeningRef,
    scopeKey: uiScopeKey,
  });

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0a0c0f]">
      {/* Isolated Full-Viewport WebGL Mount */}
      <div ref={canvasMountRef} className="fixed inset-0 h-full w-full" />

      <Suspense fallback={null}>
        {/* Opening Screen — lightweight HOME showroom chunk */}
        {!loadingState.active && activeChunk === 'HOME' && phase === 'opening' && !garageOpen && (
          <OpeningOverlay
            raceConfig={raceConfig}
            bestLaps={bestLaps}
            campaign={campaign}
            onChangeConfig={handleChangeConfig}
            onStartRace={handleStartRace}
            onStartTimeTrial={handleStartTimeTrial}
            onStartSaltFlatsJump={handleStartSaltFlatsJump}
            onStartTestingGround={handleStartTestingGround}


            trainingLabUnlocked={trainingLabUnlocked}
            onOpenCampaign={() => setCampaignOpen(true)}
            onOpenSetup={() => setSetupOpen(true)}
            onOpenGarage={handleOpenGarage}
            onChangeWeather={handleChangeWeather}
            cameraMode={settings.defaultCamera}
            onChangeCameraMode={handleChangeCameraMode}
          />
        )}

        {/* Active Race / Countdown / Practice / Qualifying / Testing Ground HUD */}
        {!loadingState.active &&
          telemetry &&
          (activeChunk === 'RACE_MODE' || activeChunk === 'TEST_TRACK') &&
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
              onCycleCameraP2={handleCycleCameraP2}
              onSelectNextTireP2={handleSelectNextTireP2}
              onTogglePitP2={handleTogglePitP2}
              onRequestPit={handleRequestPit}
              onFinishSession={handleFinishSessionEarly}
              onRepairLabCar={handleRepairLabCar}
              onResetTimeTrialLap={handleResetTimeTrialLap}
              registerFastTelemetry={registerFastTelemetry}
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

        {/* GTA-Styled Pause Screen */}
        {phase === 'paused' && (
          <PauseMenu
            trackName={currentTrack.name}
            trackLengthM={currentTrack.lengthMeters}
            sessionMode={activeSessionMode}
            activeWeather={activeWeather}
            telemetry={telemetry}
            trackOutline={trackOutline}
            settings={settings}
            disabledKeys={setupOpen || garageOpen || campaignOpen}
            onResume={handleTogglePause}
            onRestart={() =>
              isTestingSession
                ? handleStartTestingGround()
                : isCampaignSession
                  ? handleStartCampaignSession(activeSessionMode)
                  : handleStartRace(activeSessionMode)
            }
            onOpenSetup={() => setSetupOpen(true)}
            onReturnMenu={handleReturnOpening}
            onFinishSession={handleFinishSessionEarly}
            onUpdateSettings={handleSaveSettings}
            carCollisions={raceConfig.carCollisions ?? true}
            fiaRules={raceConfig.fiaRules}
            onToggleCarCollisions={(enabled) =>
              handleChangeConfig({ ...raceConfigRef.current, carCollisions: enabled })
            }
            onToggleFiaRules={(enabled) =>
              handleChangeConfig({ ...raceConfigRef.current, fiaRules: enabled })
            }
            onResetTimeTrialLap={handleResetTimeTrialLap}
            isCampaignSession={isCampaignSession}
          />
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
            trainingLabUnlocked={trainingLabUnlocked}
            onUnlockTrainingLab={handleUnlockTrainingLab}
            onLockTrainingLab={handleLockTrainingLab}
          />
        )}

        {/* Team Garage Spotlight Drawer (isolated GARAGE showroom chunk) */}
        {!loadingState.active && garageOpen && (
          <TeamGarageModal
            raceConfig={raceConfig}
            onSelect={handleChangeConfig}
            onClose={handleCloseGarage}
          />
        )}
      </Suspense>

      {loadingState.active && (
        <LoadingScreen
          progress={loadingState.progress}
          label={loadingState.label}
          trackName={currentTrack.name}
          chunk={activeChunk}
        />
      )}
    </div>
  );
}
