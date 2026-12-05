export interface SpeechOptions {
  lang?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  queue?: boolean;
}

class SpeechEngine {
  private enabled = true;
  private cachedZhVoice: SpeechSynthesisVoice | null | undefined = undefined;
  private voiceListenerAttached = false;

  private resolveZhVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
    if (!this.voiceListenerAttached && typeof synth.addEventListener === 'function') {
      this.voiceListenerAttached = true;
      synth.addEventListener('voiceschanged', () => {
        this.cachedZhVoice = undefined;
      });
    }
    if (this.cachedZhVoice !== undefined) {
      return this.cachedZhVoice;
    }
    const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
    if (voices.length === 0) return null;
    const zhVoice =
      voices.find((v) => v.lang.toLowerCase() === 'zh-cn') ??
      voices.find((v) => v.lang.toLowerCase().startsWith('zh')) ??
      null;
    this.cachedZhVoice = zhVoice;
    return zhVoice;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.cancel();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public cancel(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const synth = window.speechSynthesis;
        if (synth.speaking || synth.pending) {
          synth.cancel();
        }
      } catch {
        // Ignore speech synthesis errors in restricted environments
      }
    }
  }

  public speak(text: string, options: SpeechOptions = {}): void {
    if (!this.enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    try {
      const synth = window.speechSynthesis;
      if (!options.queue && (synth.speaking || synth.pending)) {
        synth.cancel();
      }
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = options.lang ?? 'zh-CN';
      utter.rate = options.rate ?? 1.0;
      utter.pitch = options.pitch ?? 1.0;
      utter.volume = options.volume ?? 0.95;

      const zhVoice = this.resolveZhVoice(synth);
      if (zhVoice) {
        utter.voice = zhVoice;
      }

      synth.speak(utter);
    } catch {
      // Ignore speech synthesis errors in restricted environments
    }
  }
}

export const speechEngine = new SpeechEngine();
