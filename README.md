<div align="center">

<img src="public/icon.png" alt="Redline GP" width="104" height="104" />

# Redline GP

**3D Formula 1 racer with 10 circuits, dynamic weather, live race audio, manual DRS, and 2-player split-screen.**

Built with React, TypeScript, Vite, Three.js, and **NW.js** for smooth desktop play on Linux and Windows.

</div>

---

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="src/assets/images/redline_gp_hero_1798361706289.jpg" alt="Redline GP — Golden Hour Start at Monza" />
      <br />
      <sub><strong>Golden Hour Start — Monza</strong></sub>
    </td>
    <td width="50%" align="center">
      <img src="src/assets/images/redline_gp_cockpit_1798361706701.jpg" alt="Redline GP — Cockpit View" />
      <br />
      <sub><strong>Cockpit &amp; Halo View</strong></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="src/assets/images/redline_gp_rain_1798361708456.jpg" alt="Redline GP — Wet Weather Race at Spa-Francorchamps" />
      <br />
      <sub><strong>Rain Race — Spa-Francorchamps</strong></sub>
    </td>
    <td width="50%" align="center">
      <img src="src/assets/images/redline_gp_monaco_1798361708228.jpg" alt="Redline GP — Monaco Harbour" />
      <br />
      <sub><strong>Street Circuit — Monaco</strong></sub>
    </td>
  </tr>
</table>

---

## Game Modes

- **Quick Race** — 14–16 cars on the grid with customizable track, laps, weather, and AI difficulty.
- **Campaign** — 20-round championship with 20 cars (10 active teams from the 20-team pool). Every 5 races, the bottom 3 teams are replaced by 3 fresh challengers.
- **Multiplayer** — 4-car 2-player local split-screen.
- **Time Trial** — Solo hotlaps against your personal best ghost.
- **Test Track** — Open proving ground with manual DRS and car damage testing.
- **Garage** — Inspect your team livery and car setup on the turntable.

---

## Controls

Every key can be remapped in **Settings**. Keyboard, mouse, gamepad, and touch controls are supported, and all menus support full keyboard (`Arrow`/`WASD`, `Enter`/`Space`, `Esc`/`Backspace`) and gamepad navigation.

| Action | Player 1 | Player 2 (Split-Screen) |
| --- | :---: | :---: |
| **Accelerate** | `W` | `Arrow Up` |
| **Brake** | `Space` | `Right Shift` |
| **Reverse** | `S` | `Arrow Down` |
| **Steer Left / Right** | `A` / `D` | `Arrow Left` / `Arrow Right` |
| **DRS (Manual Open / Close)** | `Q` | `/` |
| **ERS Boost** | `E` | `.` |
| **Pit Limiter** | `Left Shift` | `'` |
| **Shift Up / Down** | `R` / `F` | `]` / `[` |
| **Change Camera** | `C` | `M` |
| **Look Back** | `B` | `N` |
| **Pause** | `Esc` | `Esc` |

---

## Tracks (10 Circuits)

1. **Interlagos** (`BRA`)
2. **Monaco** (`MON`)
3. **Monza** (`ITA`)
4. **Silverstone** (`GBR`)
5. **Spa-Francorchamps** (`BEL`)
6. **Suzuka** (`JPN`)
7. **Fuji Speedway** (`JPN`)
8. **Nürburgring GP** (`GER`)
9. **Nürburgring Nordschleife 24h** (`GER`)
10. **Redline Proving Ground** (`LAB` — Test Track)

---

## Car Model & Performance

- Every car on the grid uses the shared **`public/models/rb.glb`** model with front wheel drums mounted to the steering knuckles, separated animated rear wing DRS flap, working rear brake lights, and an upright cockpit telemetry screen.
- Physics run on a dedicated Web Worker with bit-packed inputs and transferable/shared binary telemetry buffers for smooth frame pacing.
- Trackside foliage uses single-draw-call crossed-plane `InstancedMesh` trees with alpha-cutout shading.
- The legacy procedural car body mesh is disabled and never rendered.

---

## Run Locally & Build for NW.js Desktop

### Browser Dev Server

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### NW.js Desktop Build (Recommended for Best Smoothness)

```bash
npm run build:nw
```

This builds `dist/` with relative paths and writes an optimized `dist/package.json` configured with GPU rasterization, zero-copy compositing, dark startup background (`#090b0f`), and anti-throttling flags (with vsync preserved for tear-free pacing).

To run it locally with NW.js installed:

```bash
nw dist
```

Automated **Linux x64** (`RedlineGP-Linux-x64.tar.gz`) and **Windows x64** (`RedlineGP-Windows-x64.zip` with embedded `public/icon.ico`) releases are built via `.github/workflows/Desktop.yml`.

### Typecheck

```bash
npm run lint
```
