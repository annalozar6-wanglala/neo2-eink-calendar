import { pad2 } from '../core/lunar.js';

function h(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  const keys = Object.keys(attrs);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    const v = attrs[k];
    if (k === 'className') node.className = v;
    else if (k === 'textContent') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  for (let i = 0; i < children.length; i += 1) {
    const c = children[i];
    if (c !== null && c !== undefined) {
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
  }
  return node;
}

const PRESETS = [25, 45, 5];
const RECENT_COMPLETE_WINDOW_MS = 15 * 60 * 1000;

/**
 * Stateful absolute-timestamp Pomodoro controller (minute granularity, zero E-Ink second flicker).
 * Guarantees single-fire completion notification via notifiedForEndAtMs.
 */
export class FocusTimerState {
  constructor({ presetMinutes = 25, bridge = null, nowProvider = () => Date.now() } = {}) {
    this.presetMinutes = presetMinutes;
    this.running = false;
    this.endAtMs = null;
    this.pausedRemainingMs = presetMinutes * 60000;
    this.completed = false;
    this.notifiedForEndAtMs = null;
    this._bridge = bridge;
    this._now = nowProvider;
  }

  setPreset(minutes) {
    this.presetMinutes = minutes;
    this.running = false;
    this.endAtMs = null;
    this.pausedRemainingMs = minutes * 60000;
    this.completed = false;
  }

  toggleStartPause() {
    if (this.running) {
      const rem = Math.max(0, (this.endAtMs || 0) - this._now());
      this.running = false;
      this.endAtMs = null;
      this.pausedRemainingMs = rem;
      return;
    }
    if (this.completed || this.pausedRemainingMs <= 0) {
      this.pausedRemainingMs = this.presetMinutes * 60000;
      this.completed = false;
    }
    this.endAtMs = this._now() + this.pausedRemainingMs;
    this.running = true;
  }

  reset() {
    this.running = false;
    this.endAtMs = null;
    this.pausedRemainingMs = this.presetMinutes * 60000;
    this.completed = false;
  }

  /**
   * Re-evaluate remaining minutes on minute tick or foreground resume.
   * Respects runtimeState: ACTIVE speaks once; NIGHT_* stays silent; BACKGROUND catches up within 15m.
   */
  evaluate(runtimeState = 'ACTIVE') {
    if (!this.running || !this.endAtMs) {
      return this.getSnapshot();
    }
    const now = this._now();
    const remMs = this.endAtMs - now;
    if (remMs <= 0) {
      const finishedEndAt = this.endAtMs;
      this.running = false;
      this.pausedRemainingMs = 0;
      this.completed = true;

      const overdueMs = now - finishedEndAt;
      if (this.notifiedForEndAtMs !== finishedEndAt) {
        this.notifiedForEndAtMs = finishedEndAt;
        if (runtimeState === 'ACTIVE' && overdueMs <= RECENT_COMPLETE_WINDOW_MS && this._bridge) {
          this._bridge.speak('专注时间结束，请休息片刻');
        }
      }
    }
    return this.getSnapshot();
  }

  getSnapshot() {
    const totalMs = this.presetMinutes * 60000;
    const remMs = this.running && this.endAtMs
      ? Math.max(0, this.endAtMs - this._now())
      : Math.max(0, this.pausedRemainingMs);
    const remainingMinutes = Math.ceil(remMs / 60000);
    const progressRatio = totalMs > 0 ? Math.min(1, Math.max(0, (totalMs - remMs) / totalMs)) : 0;

    let endTimeLabel = '';
    if (this.running && this.endAtMs) {
      const endDate = new Date(this.endAtMs);
      endTimeLabel = `预计 ${pad2(endDate.getHours())}:${pad2(endDate.getMinutes())} 结束`;
    } else if (this.completed) {
      endTimeLabel = '本轮专注已完成 · 休息片刻';
    } else {
      endTimeLabel = '按整分钟刷新 · 无秒级闪烁';
    }

    return {
      presetMinutes: this.presetMinutes,
      running: this.running,
      completed: this.completed,
      remainingMinutes,
      filledSegments: Math.round(progressRatio * 10),
      endTimeLabel
    };
  }
}

export function renderFocusView(container, ctx) {
  container.textContent = '';
  const { focusState, runtimeState, onChange } = ctx;
  const snap = focusState.evaluate(runtimeState);

  let statusText = '待机就绪';
  if (snap.running) statusText = '专注进行中';
  else if (snap.completed) statusText = '已完成';
  else if (snap.remainingMinutes < snap.presetMinutes) statusText = '已暂停';

  const segBar = h('div', { className: 'focus-segments', 'aria-label': '专注进度' });
  for (let i = 0; i < 10; i += 1) {
    segBar.appendChild(h('div', { className: `focus-seg${i < snap.filledSegments ? ' filled' : ''}` }));
  }

  const presetRow = h('div', { className: 'focus-presets' });
  PRESETS.forEach((m) => {
    presetRow.appendChild(
      h('button', {
        type: 'button',
        className: `focus-preset-btn${snap.presetMinutes === m ? ' active' : ''}`,
        textContent: `${m} 分钟`,
        onClick: () => {
          focusState.setPreset(m);
          onChange();
        }
      })
    );
  });

  const view = h('div', { className: 'focus-view' }, [
    h('div', { className: 'focus-header' }, [
      h('div', { className: 'focus-kicker', textContent: 'DEEP FOCUS · E-INK POMODORO' }),
      h('div', { className: 'focus-status', textContent: statusText })
    ]),
    h('div', { className: 'focus-dial' }, [
      h('div', {}, [
        h('span', { className: 'focus-remaining tabular-nums', textContent: String(snap.remainingMinutes) }),
        h('span', { className: 'focus-unit', textContent: 'min' })
      ]),
      h('div', { className: 'focus-end-note', textContent: snap.endTimeLabel }),
      segBar
    ]),
    h('div', { className: 'focus-controls' }, [
      presetRow,
      h('div', { className: 'focus-actions' }, [
        h('button', {
          type: 'button',
          className: 'focus-primary-btn',
          textContent: snap.running ? '暂停专注' : (snap.completed ? '再来一轮' : '开始专注'),
          onClick: () => {
            focusState.toggleStartPause();
            onChange();
          }
        }),
        h('button', {
          type: 'button',
          className: 'focus-reset-btn',
          textContent: '重置',
          onClick: () => {
            focusState.reset();
            onChange();
          }
        })
      ])
    ])
  ]);

  container.appendChild(view);
}
