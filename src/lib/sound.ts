// Enhanced Sound Notifications using Web Audio API
// High quality synthetic chimes and tones (Zero external mp3 files required)

export type SoundPreset = 'crystal_bell' | 'marimba' | 'cash_register' | 'modern_ding' | 'luxury_chime'

class SoundNotifier {
  private ctx: AudioContext | null = null
  private selectedPreset: SoundPreset = 'luxury_chime'
  private volume: number = 0.4

  constructor() {
    if (typeof window !== 'undefined') {
      const savedPreset = localStorage.getItem('crm_sound_preset') as SoundPreset
      if (savedPreset) this.selectedPreset = savedPreset

      const savedVol = localStorage.getItem('crm_sound_volume')
      if (savedVol) this.volume = parseFloat(savedVol) || 0.4
    }
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
      if (AudioCtx) {
        this.ctx = new AudioCtx()
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  setPreset(preset: SoundPreset) {
    this.selectedPreset = preset
    if (typeof window !== 'undefined') {
      localStorage.setItem('crm_sound_preset', preset)
    }
  }

  getPreset(): SoundPreset {
    return this.selectedPreset
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol))
    if (typeof window !== 'undefined') {
      localStorage.setItem('crm_sound_volume', this.volume.toString())
    }
  }

  getVolume(): number {
    return this.volume
  }

  // Play cashier new order notification sound based on selected preset
  playNewOrderSound(overridePreset?: SoundPreset) {
    try {
      const ctx = this.getContext()
      if (!ctx) return

      const preset = overridePreset || this.selectedPreset
      const now = ctx.currentTime
      const baseVol = this.volume

      switch (preset) {
        case 'luxury_chime': {
          // Luxury 4-Tone Rich Harmonic Chime (Ebmaj7 chord: Eb5, G5, Bb5, D6)
          const notes = [622.25, 783.99, 932.33, 1174.66]
          notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator()
            const gain = ctx.createGain()
            
            // Soft sine + gentle triangle for warmth
            osc.type = idx % 2 === 0 ? 'sine' : 'triangle'
            osc.frequency.setValueAtTime(freq, now + idx * 0.08)
            
            gain.gain.setValueAtTime(0, now + idx * 0.08)
            gain.gain.linearRampToValueAtTime(baseVol * 0.35, now + idx * 0.08 + 0.02)
            gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.7)
            
            osc.connect(gain)
            gain.connect(ctx.destination)
            
            osc.start(now + idx * 0.08)
            osc.stop(now + idx * 0.08 + 0.75)
          })
          break
        }

        case 'crystal_bell': {
          // Crystal Bell Chime (C6 - E6 - G6 with natural decay)
          const freqs = [1046.50, 1318.51, 1567.98]
          freqs.forEach((freq, idx) => {
            const osc = ctx.createOscillator()
            const gain = ctx.createGain()
            osc.type = 'sine'
            osc.frequency.setValueAtTime(freq, now + idx * 0.09)

            gain.gain.setValueAtTime(baseVol * 0.3, now + idx * 0.09)
            gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.6)

            osc.connect(gain)
            gain.connect(ctx.destination)

            osc.start(now + idx * 0.09)
            osc.stop(now + idx * 0.09 + 0.65)
          })
          break
        }

        case 'marimba': {
          // Warm wooden marimba (F4 - A4 - C5 - F5)
          const notes = [349.23, 440.00, 523.25, 698.46]
          notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator()
            const gain = ctx.createGain()
            osc.type = 'triangle'
            osc.frequency.setValueAtTime(freq, now + idx * 0.07)

            gain.gain.setValueAtTime(baseVol * 0.4, now + idx * 0.07)
            gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.07 + 0.3)

            osc.connect(gain)
            gain.connect(ctx.destination)

            osc.start(now + idx * 0.07)
            osc.stop(now + idx * 0.07 + 0.35)
          })
          break
        }

        case 'cash_register': {
          // Cash Register "Ka-Ching" (dual metallic chirp + ring)
          const osc1 = ctx.createOscillator()
          const gain1 = ctx.createGain()
          osc1.type = 'triangle'
          osc1.frequency.setValueAtTime(987.77, now) // B5
          osc1.frequency.exponentialRampToValueAtTime(1318.51, now + 0.08) // E6
          gain1.gain.setValueAtTime(baseVol * 0.35, now)
          gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.2)
          osc1.connect(gain1)
          gain1.connect(ctx.destination)
          osc1.start(now)
          osc1.stop(now + 0.2)

          // Metallic bell ring
          const osc2 = ctx.createOscillator()
          const gain2 = ctx.createGain()
          osc2.type = 'sine'
          osc2.frequency.setValueAtTime(1760, now + 0.1) // A6
          gain2.gain.setValueAtTime(baseVol * 0.4, now + 0.1)
          gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.8)
          osc2.connect(gain2)
          gain2.connect(ctx.destination)
          osc2.start(now + 0.1)
          osc2.stop(now + 0.8)
          break
        }

        case 'modern_ding':
        default: {
          // Soft Modern Two-Tone Ding
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type = 'sine'
          osc.frequency.setValueAtTime(587.33, now) // D5
          osc.frequency.setValueAtTime(880.00, now + 0.12) // A5

          gain.gain.setValueAtTime(baseVol * 0.3, now)
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55)

          osc.connect(gain)
          gain.connect(ctx.destination)
          osc.start(now)
          osc.stop(now + 0.55)
          break
        }
      }
    } catch (e) {
      console.warn('Could not play order sound:', e)
    }
  }

  // Play sound for general notification
  playNotificationSound() {
    this.playNewOrderSound()
  }

  // Play "Payment Successful / To'lov qabul qilindi" celebration sound
  playSuccessSound() {
    try {
      const ctx = this.getContext()
      if (!ctx) return

      const now = ctx.currentTime
      const baseVol = this.volume

      // Ascending triumphant harp arpeggio (C5 -> E5 -> G5 -> C6)
      const chord = [523.25, 659.25, 783.99, 1046.50]
      chord.forEach((freq, idx) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, now + idx * 0.06)

        gain.gain.setValueAtTime(baseVol * 0.3, now + idx * 0.06)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + 0.5)

        osc.connect(gain)
        gain.connect(ctx.destination)

        osc.start(now + idx * 0.06)
        osc.stop(now + idx * 0.06 + 0.55)
      })
    } catch (e) {
      console.warn('Could not play success sound:', e)
    }
  }

  // Play cash register & reward celebration sound for commission and payment
  playPaymentConfirmedSound() {
    this.playNewOrderSound('cash_register')
  }
}

export const soundNotifier = new SoundNotifier()
