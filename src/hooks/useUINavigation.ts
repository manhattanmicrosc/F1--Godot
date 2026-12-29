import type { MutableRefObject } from 'react';
import { useEffect, useRef } from 'react';

interface UINavOptions {
  active: boolean;
  suspendKeys?: boolean;
  suspendKeysRef?: MutableRefObject<boolean>;
  scopeKey: string;
}

type NavDir = 'up' | 'down' | 'left' | 'right';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'input[type="range"]:not([disabled])',
  'input[type="checkbox"]:not([disabled])',
  'select:not([disabled])',
  '[role="button"]:not([aria-disabled="true"])',
  '[data-ui-focusable="true"]',
].join(', ');

const FOCUS_CLASS = 'ui-nav-focused';

function isTextInputElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return type === 'text' || type === 'search' || type === 'password' || type === 'email' || type === 'number';
  }
  return (el as HTMLElement).isContentEditable;
}

function isVisibleElement(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getTopmostScope(): HTMLElement | null {
  const scopes = Array.from(document.querySelectorAll<HTMLElement>('[data-ui-scope="true"]')).filter(
    isVisibleElement
  );
  if (scopes.length === 0) return null;
  let best = scopes[scopes.length - 1];
  let bestPriority = -1;
  for (const s of scopes) {
    const explicit = parseInt(s.getAttribute('data-ui-priority') || '', 10);
    const zRaw = parseInt(window.getComputedStyle(s).zIndex || '0', 10);
    const priority = Number.isFinite(explicit) ? explicit : Number.isFinite(zRaw) ? zRaw : 0;
    if (priority >= bestPriority) {
      bestPriority = priority;
      best = s;
    }
  }
  return best;
}

function getFocusableItems(scope: HTMLElement): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled') && isVisibleElement(el)
  );
}

function stepRangeInput(input: HTMLInputElement, deltaSign: -1 | 1): void {
  const min = parseFloat(input.min || '0');
  const max = parseFloat(input.max || '100');
  const rawStep = input.step && input.step !== 'any' ? parseFloat(input.step) : (max - min) / 20;
  const step = Number.isFinite(rawStep) && rawStep > 0 ? rawStep : 1;
  const current = parseFloat(input.value || String(min));
  const next = Math.max(min, Math.min(max, Math.round((current + deltaSign * step) * 1000) / 1000));
  if (next === current) return;

  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(input, String(next));
  } else {
    input.value = String(next);
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function findSpatialNeighbor(
  current: HTMLElement,
  items: HTMLElement[],
  dir: NavDir
): HTMLElement | null {
  const curRect = current.getBoundingClientRect();
  const cx = curRect.left + curRect.width / 2;
  const cy = curRect.top + curRect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of items) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const ex = r.left + r.width / 2;
    const ey = r.top + r.height / 2;
    const dx = ex - cx;
    const dy = ey - cy;

    let primary = 0;
    let cross = 0;
    if (dir === 'right') {
      if (dx <= 6) continue;
      primary = dx;
      cross = Math.abs(dy);
    } else if (dir === 'left') {
      if (dx >= -6) continue;
      primary = -dx;
      cross = Math.abs(dy);
    } else if (dir === 'down') {
      if (dy <= 6) continue;
      primary = dy;
      cross = Math.abs(dx);
    } else if (dir === 'up') {
      if (dy >= -6) continue;
      primary = -dy;
      cross = Math.abs(dx);
    }

    // Strongly prefer items aligned on the same row/column
    const score = primary + cross * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  if (best) return best;

  // Fallback linear wrap so focus can never get trapped at an edge
  const idx = items.indexOf(current);
  if (idx < 0 || items.length <= 1) return current;
  if (dir === 'down' || dir === 'right') return items[(idx + 1) % items.length];
  return items[(idx - 1 + items.length) % items.length];
}

function triggerBackAction(scope: HTMLElement): boolean {
  const explicitBack = scope.querySelector<HTMLElement>('[data-ui-back="true"]:not([disabled])');
  if (explicitBack && isVisibleElement(explicitBack)) {
    explicitBack.click();
    return true;
  }
  const fallbackLabels = ['back', 'close', 'cancel', 'resume'];
  const buttons = Array.from(scope.querySelectorAll<HTMLButtonElement>('button:not([disabled])')).filter(
    isVisibleElement
  );
  for (const btn of buttons) {
    const label = (btn.getAttribute('aria-label') || btn.textContent || '').trim().toLowerCase();
    if (fallbackLabels.some((kw) => label === kw || label.startsWith(`${kw} `))) {
      btn.click();
      return true;
    }
  }
  return false;
}

export function useUINavigation({
  active,
  suspendKeys = false,
  suspendKeysRef,
  scopeKey,
}: UINavOptions): void {
  const activeElRef = useRef<HTMLElement | null>(null);
  const usingKeyboardRef = useRef(false);
  const lastScopeRef = useRef<HTMLElement | null>(null);

  const isSuspended = () => Boolean(suspendKeys || suspendKeysRef?.current);

  const clearHighlight = () => {
    if (activeElRef.current) {
      activeElRef.current.classList.remove(FOCUS_CLASS);
      activeElRef.current = null;
    }
    document.querySelectorAll(`.${FOCUS_CLASS}`).forEach((el) => el.classList.remove(FOCUS_CLASS));
  };

  const setFocused = (el: HTMLElement | null, scroll = true) => {
    if (activeElRef.current && activeElRef.current !== el) {
      activeElRef.current.classList.remove(FOCUS_CLASS);
    }
    activeElRef.current = el;
    if (!el) return;
    el.classList.add(FOCUS_CLASS);
    try {
      el.focus({ preventScroll: true });
    } catch {
      // ignore focus errors on detached nodes
    }
    if (scroll) {
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch {
        // ignore
      }
    }
  };

  // Clear focus ring whenever user moves mouse / clicks directly
  useEffect(() => {
    if (!active) {
      clearHighlight();
      return;
    }
    const onPointerDown = () => {
      usingKeyboardRef.current = false;
      clearHighlight();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [active]);

  // Auto-focus first / autofocus item whenever the visible menu scope changes (including sub-panels)
  useEffect(() => {
    if (!active) {
      lastScopeRef.current = null;
      return;
    }

    const focusCurrentScope = (force: boolean) => {
      if (isSuspended()) return;
      const scope = getTopmostScope();
      if (!scope) {
        lastScopeRef.current = null;
        return;
      }
      const scopeChanged = scope !== lastScopeRef.current;
      lastScopeRef.current = scope;
      if (!force && !scopeChanged) return;
      if (!usingKeyboardRef.current) return;

      const items = getFocusableItems(scope);
      if (items.length === 0) return;
      const preferred =
        items.find((el) => el.hasAttribute('data-ui-autofocus')) ??
        items.find((el) => !el.hasAttribute('data-ui-back')) ??
        items[0];
      setFocused(preferred, false);
    };

    const timerId = window.setTimeout(() => focusCurrentScope(true), 60);

    let obsTimer = 0;
    const observer = new MutationObserver(() => {
      window.clearTimeout(obsTimer);
      obsTimer = window.setTimeout(() => focusCurrentScope(false), 45);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-ui-scope'],
    });

    return () => {
      window.clearTimeout(timerId);
      window.clearTimeout(obsTimer);
      observer.disconnect();
    };
  }, [active, suspendKeys, scopeKey]);

  // Keyboard navigation handler (Arrow Keys / WASD, Enter/Space, Escape/Backspace)
  useEffect(() => {
    if (!active) return;

    const navigate = (dir: NavDir): boolean => {
      const scope = getTopmostScope();
      if (!scope) return false;
      const items = getFocusableItems(scope);
      if (items.length === 0) return false;

      const cur =
        activeElRef.current && scope.contains(activeElRef.current) && isVisibleElement(activeElRef.current)
          ? activeElRef.current
          : document.activeElement instanceof HTMLElement && scope.contains(document.activeElement) && items.includes(document.activeElement)
            ? document.activeElement
            : null;

      if (!cur) {
        usingKeyboardRef.current = true;
        const preferred =
          items.find((el) => el.hasAttribute('data-ui-autofocus')) ??
          items.find((el) => !el.hasAttribute('data-ui-back')) ??
          items[0];
        setFocused(preferred);
        return true;
      }

      if (cur instanceof HTMLInputElement && cur.type === 'range' && (dir === 'left' || dir === 'right')) {
        stepRangeInput(cur, dir === 'right' ? 1 : -1);
        setFocused(cur, false);
        return true;
      }

      usingKeyboardRef.current = true;
      const next = findSpatialNeighbor(cur, items, dir);
      if (next) {
        setFocused(next);
        return true;
      }
      return false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isSuspended()) return;
      const target = e.target as Element | null;
      const typing = isTextInputElement(target);

      const code = e.code;

      if (!typing) {
        let dir: NavDir | null = null;
        if (code === 'ArrowUp' || code === 'KeyW') dir = 'up';
        else if (code === 'ArrowDown' || code === 'KeyS') dir = 'down';
        else if (code === 'ArrowLeft' || code === 'KeyA') dir = 'left';
        else if (code === 'ArrowRight' || code === 'KeyD') dir = 'right';

        if (dir) {
          if (navigate(dir)) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }

        if (code === 'Enter' || code === 'NumpadEnter' || code === 'KeyF' || code === 'Space') {
          const scope = getTopmostScope();
          if (!scope) return;
          const items = getFocusableItems(scope);
          const cur =
            activeElRef.current && scope.contains(activeElRef.current)
              ? activeElRef.current
              : document.activeElement instanceof HTMLElement && scope.contains(document.activeElement) && items.includes(document.activeElement)
                ? document.activeElement
                : null;
          if (cur) {
            e.preventDefault();
            e.stopPropagation();
            if (cur instanceof HTMLInputElement && cur.type === 'range') {
              stepRangeInput(cur, 1);
            } else {
              cur.click();
            }
            return;
          }
          // First press without active element highlights the primary option
          const preferred =
            items.find((el) => el.hasAttribute('data-ui-autofocus')) ?? items[0] ?? null;
          if (preferred) {
            e.preventDefault();
            usingKeyboardRef.current = true;
            setFocused(preferred);
          }
          return;
        }
      }

      if ((code === 'Escape' || code === 'Backspace') && !e.repeat && !typing) {
        const scope = getTopmostScope();
        if (!scope) return;
        // Let App.tsx handle top-level modal Escape when no inner explicit back button exists in a sub-panel
        const handled = triggerBackAction(scope);
        if (handled) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [active, suspendKeys]);

  // Gamepad UI navigation polling (D-pad / Left Stick / A confirm / B back)
  useEffect(() => {
    if (!active || suspendKeys) return;
    let raf = 0;
    let lastDir: NavDir | null = null;
    let nextRepeatMs = 0;
    let prevConfirm = false;
    let prevBack = false;

    const dispatchDir = (dir: NavDir) => {
      const scope = getTopmostScope();
      if (!scope) return;
      const items = getFocusableItems(scope);
      if (items.length === 0) return;

      const cur =
        activeElRef.current && scope.contains(activeElRef.current) && isVisibleElement(activeElRef.current)
          ? activeElRef.current
          : null;

      usingKeyboardRef.current = true;
      if (!cur) {
        const preferred =
          items.find((el) => el.hasAttribute('data-ui-autofocus')) ??
          items.find((el) => !el.hasAttribute('data-ui-back')) ??
          items[0];
        setFocused(preferred);
        return;
      }

      if (cur instanceof HTMLInputElement && cur.type === 'range' && (dir === 'left' || dir === 'right')) {
        stepRangeInput(cur, dir === 'right' ? 1 : -1);
        setFocused(cur, false);
        return;
      }

      const next = findSpatialNeighbor(cur, items, dir);
      if (next) setFocused(next);
    };

    const tick = (now: number) => {
      if (isSuspended()) {
        lastDir = null;
        prevConfirm = false;
        prevBack = false;
        raf = requestAnimationFrame(tick);
        return;
      }
      const pads = navigator.getGamepads?.();
      if (pads) {
        let gp: Gamepad | null = null;
        for (let i = 0; i < pads.length; i++) {
          if (pads[i]?.connected) {
            gp = pads[i];
            break;
          }
        }
        if (gp) {
          const ax = gp.axes[0] ?? 0;
          const ay = gp.axes[1] ?? 0;
          let dir: NavDir | null = null;
          if (gp.buttons[12]?.pressed || ay < -0.55) dir = 'up';
          else if (gp.buttons[13]?.pressed || ay > 0.55) dir = 'down';
          else if (gp.buttons[14]?.pressed || ax < -0.55) dir = 'left';
          else if (gp.buttons[15]?.pressed || ax > 0.55) dir = 'right';

          if (dir) {
            if (dir !== lastDir || now >= nextRepeatMs) {
              dispatchDir(dir);
              nextRepeatMs = now + (dir !== lastDir ? 340 : 135);
              lastDir = dir;
            }
          } else {
            lastDir = null;
          }

          const confirmDown = Boolean(gp.buttons[0]?.pressed);
          if (confirmDown && !prevConfirm) {
            const scope = getTopmostScope();
            const cur =
              activeElRef.current && scope?.contains(activeElRef.current)
                ? activeElRef.current
                : null;
            if (cur) {
              if (cur instanceof HTMLInputElement && cur.type === 'range') {
                stepRangeInput(cur, 1);
              } else {
                cur.click();
              }
            } else if (scope) {
              const items = getFocusableItems(scope);
              const preferred =
                items.find((el) => el.hasAttribute('data-ui-autofocus')) ??
                items.find((el) => !el.hasAttribute('data-ui-back')) ??
                items[0];
              if (preferred) {
                usingKeyboardRef.current = true;
                setFocused(preferred);
              }
            }
          }
          prevConfirm = confirmDown;

          const backDown = Boolean(gp.buttons[1]?.pressed);
          if (backDown && !prevBack) {
            const scope = getTopmostScope();
            if (scope) triggerBackAction(scope);
          }
          prevBack = backDown;
        }
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, suspendKeys]);
}
