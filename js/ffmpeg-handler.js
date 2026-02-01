/**
 * FFmpeg Handler for Antigravity Video Editor
 * Encapsulates FFmpeg.wasm operations
 */

export class FFmpegHandler {
    constructor() {
        this.ffmpeg = null;
        this.loaded = false;
    }

    async init() {
        if (this.loaded) return;

        const { FFmpeg } = window.FFmpegWASM;
        this.ffmpeg = new FFmpeg();

        // Listen for progress
        this.ffmpeg.on('progress', ({ progress, time }) => {
            console.log(`Progress: ${(progress * 100).toFixed(2)}%`);
            window.dispatchEvent(new CustomEvent('ffmpeg-progress', { 
                detail: { progress, time } 
            }));
        });

        // Listen for log
        this.ffmpeg.on('log', ({ message }) => {
            console.log('FFmpeg:', message);
        });

        // Load FFmpeg - single-threaded core (no SharedArrayBuffer required)
        const baseURL = '/lib/ffmpeg';
        await this.ffmpeg.load({
            coreURL: `${baseURL}/ffmpeg-core.js`,
            wasmURL: `${baseURL}/ffmpeg-core.wasm`
        });

        this.loaded = true;
        console.log('FFmpeg loaded successfully');
    }

    async writeFile(name, data) {
        await this.ffmpeg.writeFile(name, data);
    }

    async readFile(name) {
        return await this.ffmpeg.readFile(name);
    }

    async exec(args) {
        return await this.ffmpeg.exec(args);
    }

    // BUG-029 FIX: Add deleteFile method for cleanup
    async deleteFile(name) {
        try {
            await this.ffmpeg.deleteFile(name);
        } catch (e) {
            console.warn(`Could not delete ${name}:`, e);
        }
    }
}

export const ffmpegHandler = new FFmpegHandler();
