export type MicProblem = 'denied' | 'missing' | 'busy' | 'insecure';

export class MicError extends Error {
  constructor(readonly problem: MicProblem) {
    super(problem);
  }
}

/**
 * Owns the AudioContext and the graph:
 *
 *   mic or recorded sample -> AudioWorklet -> analysis worker
 *                          \-> AnalyserNode (visuals only)
 *
 * Samples go through exactly the same nodes as the microphone.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  analyser: AnalyserNode | null = null;
  /** Called when the OS suspends or resumes audio (backgrounding, phone calls). */
  onRunning: (running: boolean) => void = () => {};
  /** Called when the microphone disappears while in use. */
  onMicLost: () => void = () => {};
  private worklet: AudioWorkletNode | null = null;
  private starting: Promise<void> | null = null;
  private mic: MediaStreamAudioSourceNode | null = null;
  private playing: AudioBufferSourceNode | null = null;

  constructor(private readonly attach: (port: MessagePort, sampleRate: number) => Promise<void>) {
    // iOS leaves the context suspended or "interrupted" until a gesture.
    const resume = () => {
      if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') void this.ctx.resume();
    };
    for (const e of ['pointerup', 'touchend', 'keydown']) window.addEventListener(e, resume, { passive: true });
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && resume());
  }

  /** Create the graph. The first call must come from a user gesture. */
  ensure(): Promise<void> {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.ctx.onstatechange = () => this.onRunning(this.ctx?.state === 'running');
      void this.ctx.resume();
    }
    this.starting ??= this.build(this.ctx).catch((e: unknown) => {
      this.starting = null;
      throw e;
    });
    return this.starting;
  }

  private async build(ctx: AudioContext): Promise<void> {
    await ctx.audioWorklet.addModule(new URL('worklets/capture.js', document.baseURI));
    const worklet = new AudioWorkletNode(ctx, 'binaural-capture', {
      numberOfInputs: 1,
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    const { port1, port2 } = new MessageChannel();
    worklet.port.postMessage({ port: port1 }, [port1]);
    await this.attach(port2, ctx.sampleRate);
    // Safari only pulls nodes that reach the destination. The worklet outputs silence.
    worklet.connect(ctx.destination);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0;
    analyser.minDecibels = -100;
    analyser.maxDecibels = -20;
    this.worklet = worklet;
    this.analyser = analyser;
  }

  get listening(): boolean {
    return this.mic !== null;
  }

  /** Open the raw microphone: every "voice enhancement" would destroy an impact's transient. */
  async startMic(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) throw new MicError(window.isSecureContext ? 'missing' : 'insecure');
    const ready = this.ensure();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      throw new MicError(name === 'NotFoundError' ? 'missing' : name === 'NotReadableError' ? 'busy' : 'denied');
    }
    await ready;
    this.stopMic();
    const mic = this.ctx!.createMediaStreamSource(stream);
    stream.getAudioTracks()[0]!.onended = () => {
      if (this.mic !== mic) return;
      this.stopMic();
      this.onMicLost();
    };
    this.mic = mic;
    if (!this.playing) this.connect(mic);
  }

  stopMic(): void {
    this.mic?.mediaStream.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    this.mic?.disconnect();
    this.mic = null;
  }

  private connect(node: AudioNode): void {
    node.connect(this.worklet!);
    node.connect(this.analyser!);
  }

  /**
   * Play a recording through the pipeline and the speaker. The mic is unplugged meanwhile so the
   * speaker's own sound is not heard twice.
   */
  async playSample(wav: ArrayBuffer): Promise<void> {
    await this.ensure();
    const ctx = this.ctx!;
    const buffer = await ctx.decodeAudioData(wav);
    this.playing?.stop();
    this.mic?.disconnect();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    this.connect(source);
    source.connect(ctx.destination);
    this.playing = source;
    await new Promise<void>((resolve) => {
      source.onended = () => resolve();
      source.start();
    });
    source.disconnect();
    if (this.playing === source) {
      this.playing = null;
      if (this.mic) this.connect(this.mic);
    }
  }

  /** Play a stored clip to the speaker only. It does not enter the pipeline. */
  async preview(pcm: Float32Array, sampleRate: number): Promise<void> {
    await this.ensure();
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(1, pcm.length, sampleRate);
    buffer.getChannelData(0).set(pcm);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    await new Promise<void>((resolve) => {
      source.onended = () => resolve();
      source.start();
    });
  }
}
