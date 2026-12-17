import type { AlertButton, AlertOptions } from 'react-native';

export type PopupTone = 'success' | 'error' | 'warning' | 'info' | 'confirm';

export interface Popup {
  id: number;
  title: string;
  message?: string | null;
  buttons: AlertButton[];
  options?: AlertOptions;
  tone: PopupTone;
}

function toneFor(title: string, buttons: AlertButton[]): PopupTone {
  if (buttons.some(button => button.style === 'destructive')) return 'warning';
  if (/error|failed|could not|cannot|unable|invalid|denied|mismatch|not (sent|saved|found)|insufficient|out of stock/i.test(title)) return 'error';
  if (/required|missing|permission|not ready|add a reason|check |declined|rejected/i.test(title)) return 'warning';
  if (/\b(done|saved|success|successful|updated|sent|added|delivered|accepted|verified|published|approved|downloaded|removed|reactivated)\b/i.test(title)) return 'success';
  return buttons.length > 1 ? 'confirm' : 'info';
}

const queue: Popup[] = [];
const layers: symbol[] = [];
const listeners = new Set<() => void>();
let serial = 0;
const notify = () => listeners.forEach(listener => listener());

// Keep the existing Alert.alert call signature, including multi-option menus.
export const AppAlert = {
  alert(title: string | null | undefined, message?: string | null, actions?: AlertButton[], options?: AlertOptions) {
    const buttons = actions?.length ? actions : [{ text: 'OK' }];
    queue.push({ id: ++serial, title: title ?? '', message, buttons, options, tone: toneFor(title ?? '', buttons) });
    notify();
  },
};

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// A native modal owns a separate window. Only its topmost layer should show messages.
export function registerLayer(layer: symbol) {
  layers.push(layer);
  notify();
  return () => {
    const index = layers.indexOf(layer);
    if (index >= 0) layers.splice(index, 1);
    notify();
  };
}

export function currentPopup(layer?: symbol): Popup | undefined {
  return layers[layers.length - 1] === layer ? queue[0] : undefined;
}

export function finish(popup: Popup, button?: AlertButton) {
  if (queue[0] !== popup || (!button && !popup.options?.cancelable)) return;
  queue.shift();
  notify();
  if (button) button.onPress?.();
  else popup.options?.onDismiss?.();
}
