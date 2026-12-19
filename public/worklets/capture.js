/**
 * Runs on the audio thread. Batches 128-sample render quanta into 512-sample frames and posts
 * them straight to the analysis worker, which owns the 3-second ring buffer. The main thread
 * never touches the audio.
 */
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(512);
    this.fill = 0;
    this.out = null;
    this.port.onmessage = (e) => {
      this.out = e.data.port;
    };
  }

  process(inputs) {
    const input = inputs[0];
    const channel = input && input[0];
    const length = channel ? channel.length : 128;
    for (let i = 0; i < length; i++) {
      this.frame[this.fill++] = channel ? channel[i] : 0;
      if (this.fill === this.frame.length) {
        if (this.out) this.out.postMessage(this.frame, [this.frame.buffer]);
        this.frame = new Float32Array(512);
        this.fill = 0;
      }
    }
    return true;
  }
}

registerProcessor('binaural-capture', CaptureProcessor);
