import { ffmpegHandler } from './ffmpeg-handler.js';
import { Project } from './project.js';
import { History } from './history.js';
import { TimelineV2 } from './timeline-v2.js';
import { PreviewRenderer } from './preview-renderer.js';
import { AudioEngine } from './audio-engine.js';
import { Exporter } from './exporter.js';

const elements = {
    dropTarget: document.getElementById('drop-target'),
    fileInput: document.getElementById('file-input'),
    videoPreview: document.getElementById('video-preview'),
    previewCanvas: document.getElementById('preview-canvas'),
    emptyState: document.getElementById('empty-state'),
    loadingOverlay: document.getElementById('loading-overlay'),
    timestamp: document.getElementById('timestamp-pill'),
    exportBtn: document.getElementById('export-btn'),
    playPauseBtn: document.getElementById('play-pause-btn'),
    aspectRatioPill: document.getElementById('aspect-ratio-pill'),
    resolutionPill: document.getElementById('resolution-pill'),
    prevFrameBtn: document.getElementById('prev-frame'),
    nextFrameBtn: document.getElementById('next-frame'),
    fabVideo: document.getElementById('fab-video'),
    fabAudio: document.getElementById('fab-audio'),
    fabCaption: document.getElementById('fab-caption')
};

class App {
    constructor() {
        this.project = new Project();
        this.history = new History(this.project);
        
        this.timeline = new TimelineV2('timeline-visual', this.project, (time) => this.seek(time));
        this.preview = new PreviewRenderer('preview-canvas', elements.videoPreview, this.project);
        this.audioEngine = new AudioEngine(this.project, elements.videoPreview);
        
        this.currentSrcId = null;
        this.currentSrcUrl = null;
        this.initEventListeners();
        this.initProjectSubscription();
    }

    initEventListeners() {
        elements.fileInput.addEventListener('change', (e) => this.handleFileSelect(e));
        
        elements.dropTarget.addEventListener('dragover', (e) => {
            e.preventDefault();
            elements.dropTarget.classList.add('active');
        });

        elements.dropTarget.addEventListener('dragleave', () => {
            elements.dropTarget.classList.remove('active');
        });

        elements.dropTarget.addEventListener('drop', (e) => {
            e.preventDefault();
            elements.dropTarget.classList.remove('active');
            const files = e.dataTransfer.files;
            if (files.length > 0) this.handleFileSelect({ target: { files } });
        });

        elements.playPauseBtn.onclick = () => this.togglePlay();

        if (elements.prevFrameBtn) {
            elements.prevFrameBtn.onclick = () => this.seek(elements.videoPreview.currentTime - (1/30));
        }
        if (elements.nextFrameBtn) {
            elements.nextFrameBtn.onclick = () => this.seek(elements.videoPreview.currentTime + (1/30));
        }

        // FAB Handlers
        elements.fabVideo.onclick = () => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'video/*';
            input.onchange = (e) => {
                const file = e.target.files[0];
                if (file) this.addVideoFile(file);
            };
            input.click();
        };

        elements.fabAudio.onclick = () => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'audio/*';
            input.onchange = (e) => {
                const file = e.target.files[0];
                if (file) this.addAudioFile(file);
            };
            input.click();
        };

        elements.fabCaption.onclick = () => this.addCaption();

        if (elements.aspectRatioPill) {
            elements.aspectRatioPill.onclick = () => this.cycleAspectRatio();
        }
        if (elements.resolutionPill) {
            elements.resolutionPill.onclick = () => this.cycleResolution();
        }

        elements.videoPreview.addEventListener('timeupdate', () => {
            // Convert video.currentTime (offset within current clip) to project timeline time
            const activeClip = this.project.tracks.video.find(c => c.id === this.currentSrcId);
            if (activeClip) {
                const projectTime = activeClip.start + elements.videoPreview.currentTime - (activeClip.trimIn || 0);
                this.project.setPlayhead(projectTime);
            }
            this.updateTimestamp();
        });

        elements.videoPreview.addEventListener('ended', () => {
            // When current clip ends, advance to next clip if available
            const orderedClips = [...this.project.tracks.video].sort((a,b) => a.start - b.start);
            const currentIdx = orderedClips.findIndex(c => c.id === this.currentSrcId);
            
            if (currentIdx >= 0 && currentIdx < orderedClips.length - 1) {
                // Not the last clip - advance to next
                const nextClip = orderedClips[currentIdx + 1];
                this.project.setPlayhead(nextClip.start);
                this.syncPreviewSource(false, true); // force=false, forcePlay=true
            } else {
                // Last clip ended - reset to beginning
                this.project.setPlayhead(0);
                this.syncPreviewSource(true); // force refresh to first clip
            }
        });

        elements.videoPreview.addEventListener('play', () => this.updatePlayButton());
        elements.videoPreview.addEventListener('pause', () => this.updatePlayButton());
        
        // Key bindings...
        window.addEventListener('keydown', (e) => {
            const isInput = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable;
            if (isInput) return;

            if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
                e.preventDefault();
                this.history.undo();
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
                e.preventDefault();
                this.history.redo();
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'c') {
                e.preventDefault();
                this.copyClip();
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'v') {
                e.preventDefault();
                this.pasteClip();
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
                e.preventDefault();
                this.duplicateClip();
            } else if (e.code === 'Space') {
                e.preventDefault();
                this.togglePlay();
            } else if (e.code === 'KeyS' && !e.ctrlKey && !e.metaKey) {
                this.splitClip();
            } else if (e.code === 'Delete' || e.code === 'Backspace') {
                this.deleteSelectedClip();
            } else if (e.code === 'ArrowLeft') {
                e.preventDefault();
                this.seek(elements.videoPreview.currentTime - (1/30));
            } else if (e.code === 'ArrowRight') {
                e.preventDefault();
                this.seek(elements.videoPreview.currentTime + (1/30));
            }
        });

        elements.exportBtn.onclick = async () => {
            try {
                this.showToast('Starting export...');
                this.showLoading('Rendering your Video', true);

                // Listen for progress updates
                const progressHandler = (e) => {
                    const pct = Math.min(100, Math.round(e.detail.progress * 100));
                    this.updateExportProgress(pct);
                };
                window.addEventListener('ffmpeg-progress', progressHandler);

                // Get current resolution and aspect ratio settings
                const resText = elements.resolutionPill ? elements.resolutionPill.querySelector('span').textContent : '1080p';
                const aspectText = elements.aspectRatioPill ? elements.aspectRatioPill.querySelector('span').textContent : '16:9';
                const exportOptions = {
                    resolution: resText,
                    aspectRatio: aspectText
                };

                const exporter = new Exporter(this.project, exportOptions);
                await exporter.export();

                window.removeEventListener('ffmpeg-progress', progressHandler);
                this.hideLoading();
                this.showToast('Export complete!');
            } catch (error) {
                console.error('Export error:', error);
                this.hideLoading();
                this.showToast(`Export failed: ${error.message}`);
            }
        };

        // Caption Style Panel
        this.initCaptionPanel();
        
        // Focus Mode (merged fullscreen + collapse) and caption drag
        this.initCaptionDrag();
        this.initFocusMode();
    }

    handleFileSelect(e) {
        const file = e.target.files[0];
        if (!file) return;

        if (file.type.startsWith('video/')) {
            this.addVideoFile(file);
        } else if (file.type.startsWith('audio/')) {
            this.addAudioFile(file);
        }
    }

    addVideoFile(file) {
        this.showLoading('Analyzing video...');
        const tempVideo = document.createElement('video');
        const url = URL.createObjectURL(file);
        tempVideo.src = url;
        
        tempVideo.onloadedmetadata = () => {
            const duration = tempVideo.duration;
            
            // Calculate timeline end (rightmost video) to append new clip
            const videoTrack = this.project.tracks.video;
            const timelineEnd = videoTrack.length > 0 
                ? Math.max(...videoTrack.map(c => c.end))
                : 0;
            
            // If playhead is at 0 and no clips, start at 0. Otherwise append.
            const start = timelineEnd;

            this.history.push('Add video clip');
            this.project.addClip('video', {
                id: Date.now() + Math.random(),
                file: file,
                name: file.name,
                start: start,
                end: start + duration,
                trimIn: 0,
                trimOut: 0
            });
            
            // Update total project duration
            const maxEnd = Math.max(this.project.duration || 0, start + duration);
            this.project.duration = maxEnd;
            
            URL.revokeObjectURL(url);
            this.hideLoading();
            this.showToast(`Added video: ${file.name}`);
            
            // If it's the first clip, load it into preview immediately
            if (this.project.tracks.video.length === 1) {
                this.syncPreviewSource(true);
            }
        };
        
        tempVideo.onerror = () => {
            this.hideLoading();
            this.showToast('Failed to load video metadata');
            URL.revokeObjectURL(url);
        };
    }

    syncPreviewSource(force = false, forcePlay = false) {
        const playhead = this.project.playhead;
        // Use exclusive end (< c.end) to prevent matching previous clip at boundary
        const rawClip = this.project.tracks.video.find(c => playhead >= c.start && playhead < c.end);
        
        // Handle Gaps: If no video clip at this time, clear the preview
        if (!rawClip) {
            if (this.currentSrcId !== null) {
                this.currentSrcId = null;
                if (this.currentSrcUrl) {
                    URL.revokeObjectURL(this.currentSrcUrl);
                    this.currentSrcUrl = null;
                }
                elements.videoPreview.src = '';
                elements.emptyState.style.display = 'flex';
                elements.previewCanvas.style.display = 'none';
            }
            return;
        }

        // CRITICAL: Use getClipWithFile to retrieve actual File object
        const activeClip = this.project.getClipWithFile(rawClip);
        
        if (!activeClip || !activeClip.file) {
            console.warn('No file found for clip', rawClip.id);
            return;
        }

        // If it's a different clip/file, switch the source
        if (force || activeClip.id !== this.currentSrcId) {
            // Memory Management: Revoke old URL
            if (this.currentSrcUrl) {
                URL.revokeObjectURL(this.currentSrcUrl);
            }

            // Determine if we should resume playback after loading
            const wasPlaying = forcePlay || !elements.videoPreview.paused;
            
            this.currentSrcId = activeClip.id;
            this.currentSrcUrl = URL.createObjectURL(activeClip.file);
            
            elements.emptyState.style.display = 'none';
            elements.previewCanvas.style.display = 'block';
            
            // Use addEventListener with { once: true } for reliable callback
            const onLoaded = () => {
                elements.previewCanvas.width = elements.videoPreview.videoWidth;
                elements.previewCanvas.height = elements.videoPreview.videoHeight;
                
                const offset = playhead - activeClip.start + (activeClip.trimIn || 0);
                elements.videoPreview.currentTime = offset;
                
                if (wasPlaying) {
                    elements.videoPreview.play().catch(e => {
                        if (e.name !== 'AbortError') console.error('Play error:', e);
                    });
                }
                this.preview.draw();
            };
            
            // CRITICAL: Add listener BEFORE setting src to ensure we catch the event
            elements.videoPreview.addEventListener('loadeddata', onLoaded, { once: true });
            elements.videoPreview.src = this.currentSrcUrl;
            elements.videoPreview.load(); // Force reload to trigger the event
        }
    }


    cycleAspectRatio() {
        const ratios = ['16:9', '9:16', '1:1', '4:3'];
        const spanEl = elements.aspectRatioPill.querySelector('span');
        const current = spanEl.textContent;
        const nextIdx = (ratios.indexOf(current) + 1) % ratios.length;
        const next = ratios[nextIdx];
        spanEl.textContent = next;
        
        // Actually apply the aspect ratio to the canvas
        if (this.preview) {
            this.preview.setAspectRatio(next);
        }
        
        this.showToast(`Aspect Ratio: ${next}`);
    }

    cycleResolution() {
        const res = ['720p', '1080p', '1440p', '4K'];
        const spanEl = elements.resolutionPill.querySelector('span');
        const current = spanEl.textContent;
        const nextIdx = (res.indexOf(current) + 1) % res.length;
        const next = res[nextIdx];
        spanEl.textContent = next;
        this.showToast(`Export Resolution: ${next}`);
    }

    addCaption() {
        const text = prompt('Enter caption text:');
        if (text && text.trim()) {
            this.history.push('Add caption');
            
            // Auto-append to end of caption track
            const captionTrack = this.project.tracks.caption;
            const trackEnd = captionTrack.length > 0 
                ? Math.max(...captionTrack.map(c => c.end)) 
                : 0;
            
            this.project.addClip('caption', {
                id: Date.now() + Math.random(),
                text: text.trim(),
                start: trackEnd,
                end: trackEnd + 3, // Default 3 sec
                style: { fontSize: 24, color: '#ffffff', backgroundColor: '#000000', position: 'bottom' }
            });
            this.showToast('Caption added');
        }
    }

    addAudioFile(file) {
        if (!file.type.startsWith('audio/')) {
            this.showToast('Please select a valid audio file');
            return;
        }
        
        // Get audio duration
        const tempAudio = new Audio();
        const url = URL.createObjectURL(file);
        tempAudio.src = url;
        tempAudio.onloadedmetadata = () => {
            const duration = tempAudio.duration;
            
            // Auto-append to end of audio track
            const audioTrack = this.project.tracks.audio;
            const trackEnd = audioTrack.length > 0 
                ? Math.max(...audioTrack.map(c => c.end)) 
                : 0;
            
            this.history.push('Add audio');
            this.project.addClip('audio', {
                id: Date.now() + Math.random(),
                file: file,
                name: file.name,
                start: trackEnd,
                end: trackEnd + duration,
                trimIn: 0,
                trimOut: 0
            });
            this.showToast('Audio added');
            URL.revokeObjectURL(url);
        };
    }

    splitClip() {
        if (!this.timeline.selectedClip) {
            this.showToast('Select a clip to split');
            return;
        }
        const clip = this.project.getClipWithFile(this.timeline.selectedClip);
        const type = this.timeline.selectedType;
        const playhead = this.project.playhead;

        if (playhead <= clip.start || playhead >= clip.end) {
            this.showToast('Move playhead over clip to split');
            return;
        }

        this.history.push('Split clip');
        const secondPart = JSON.parse(JSON.stringify(clip));
        secondPart.id = Date.now() + Math.random();
        secondPart.file = clip.file;
        
        const originalEnd = clip.end;
        this.project.updateClip(type, clip.id, { end: playhead });
        
        secondPart.start = playhead;
        secondPart.end = originalEnd;

        this.project.addClip(type, secondPart);
        this.showToast('Clip split');
    }

    deleteSelectedClip() {
        if (!this.timeline.selectedClip) return;
        
        // Edge Case: If deleting the currently loaded video, clear preview
        if (this.timeline.selectedType === 'video' && 
            this.timeline.selectedClip.id === this.currentSrcId) {
            
            this.currentSrcId = null;
            elements.videoPreview.src = '';
            elements.videoPreview.removeAttribute('src'); // Ensure it's gone
            elements.emptyState.style.display = 'flex';
            elements.previewCanvas.style.display = 'none';
        }

        this.history.push('Delete clip');
        this.project.removeClip(this.timeline.selectedType, this.timeline.selectedClip.id);
        this.timeline.selectedClip = null;
    }

    // ========== CLIP COPY/PASTE/DUPLICATE ==========
    copyClip() {
        if (!this.timeline.selectedClip) {
            this.showToast('Select a clip to copy');
            return;
        }
        // Deep clone the clip
        this.clipboardClip = JSON.parse(JSON.stringify(this.timeline.selectedClip));
        this.clipboardType = this.timeline.selectedType;
        // For video/audio, store file reference separately (can't JSON stringify File object)
        const originalClip = this.project.getClipWithFile(this.timeline.selectedClip);
        if (originalClip.file) {
            this.clipboardFile = originalClip.file;
        }
        this.showToast('Clip copied');
    }

    pasteClip() {
        if (!this.clipboardClip) {
            this.showToast('Nothing to paste');
            return;
        }
        
        const clip = { ...this.clipboardClip };
        const duration = clip.end - clip.start;
        const playhead = this.project.playhead;
        
        // Set new timing at playhead
        clip.id = Date.now() + Math.random();
        clip.start = playhead;
        clip.end = playhead + duration;
        
        // Restore file for video/audio
        if (this.clipboardFile) {
            clip.file = this.clipboardFile;
        }
        
        this.history.push('Paste clip');
        this.project.addClip(this.clipboardType, clip);
        this.showToast('Clip pasted');
    }

    duplicateClip() {
        if (!this.timeline.selectedClip) {
            this.showToast('Select a clip to duplicate');
            return;
        }
        
        const originalClip = this.project.getClipWithFile(this.timeline.selectedClip);
        const type = this.timeline.selectedType;
        const duration = originalClip.end - originalClip.start;
        
        // Clone and place right after original
        const newClip = JSON.parse(JSON.stringify(this.timeline.selectedClip));
        newClip.id = Date.now() + Math.random();
        newClip.start = originalClip.end;
        newClip.end = originalClip.end + duration;
        
        // Restore file for video/audio
        if (originalClip.file) {
            newClip.file = originalClip.file;
        }
        
        this.history.push('Duplicate clip');
        this.project.addClip(type, newClip);
        this.showToast('Clip duplicated');
    }

    initProjectSubscription() {
        this.project.subscribe(({ type, data }) => {
            this.updateUI();
        });
    }

    togglePlay() {
        if (elements.videoPreview.paused) {
            elements.videoPreview.play();
        } else {
            elements.videoPreview.pause();
        }
    }

    updatePlayButton() {
        const paused = elements.videoPreview.paused;
        const playIcon = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
        const pauseIcon = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';
        
        elements.playPauseBtn.innerHTML = paused ? playIcon : pauseIcon;
        
        // Also update focus footer button
        const focusPlayPause = document.getElementById('focus-play-pause');
        if (focusPlayPause) {
            focusPlayPause.innerHTML = paused ? playIcon : pauseIcon;
        }
    }

    updateUI() {
        this.updateTimestamp();
    }

    seek(time) {
        const newTime = Math.max(0, Math.min(time, this.project.duration || Infinity));
        this.project.setPlayhead(newTime);
        
        // Find the correct clip and adjust videoPreview.currentTime
        const rawClip = this.project.tracks.video.find(c => newTime >= c.start && newTime <= c.end);
        
        if (rawClip) {
            const activeClip = this.project.getClipWithFile(rawClip);
            if (activeClip && activeClip.id === this.currentSrcId) {
                const offset = newTime - activeClip.start + (activeClip.trimIn || 0);
                elements.videoPreview.currentTime = offset;
            } else {
                this.syncPreviewSource();
            }
        }
        
        this.updateTimestamp();
    }


    updateTimestamp() {
        const current = this.project.playhead || 0;
        const total = this.project.duration || 0;
        if (elements.timestamp) {
            elements.timestamp.textContent = `${this.formatTime(current)} / ${this.formatTime(total)}`;
        }
    }

    formatTime(seconds) {
        const m = Math.floor(seconds / 60);
        const s = Math.floor(seconds % 60);
        return `${m}:${s.toString().padStart(2, '0')}`;
    }
    
    showToast(message) {
        const toast = document.createElement('div');
        toast.style.cssText = 'position: fixed; bottom: 35vh; left: 50%; transform: translateX(-50%); background: rgba(0,0,0,0.9); backdrop-filter: blur(10px); padding: 1.2vh 2.5vh; border-radius: 5vh; border: 1px solid var(--glass-border); color: white; font-size: 1.4vh; z-index: 1000; box-shadow: 0 10px 30px rgba(0,0,0,0.5); transition: all 0.3s;';
        toast.textContent = message;
        document.body.appendChild(toast);
        setTimeout(() => { 
            toast.style.opacity = '0'; 
            toast.style.transform = 'translateX(-50%) translateY(20px)'; 
            setTimeout(() => toast.remove(), 300); 
        }, 3000);
    }

    showLoading(text, showProgress = false) {
        elements.loadingOverlay.style.display = 'flex';
        document.getElementById('loading-text').textContent = text;
        
        const progressContainer = document.getElementById('export-progress-container');
        const progressText = document.getElementById('export-progress-text');
        const progressBar = document.getElementById('export-progress-bar');
        
        if (showProgress) {
            progressContainer.style.display = 'block';
            progressText.style.display = 'block';
            progressBar.style.width = '0%';
            progressText.textContent = '0%';
        } else {
            progressContainer.style.display = 'none';
            progressText.style.display = 'none';
        }
    }

    updateExportProgress(pct) {
        const progressBar = document.getElementById('export-progress-bar');
        const progressText = document.getElementById('export-progress-text');
        progressBar.style.width = `${pct}%`;
        progressText.textContent = `${pct}%`;
    }

    hideLoading() {
        elements.loadingOverlay.style.display = 'none';
        document.getElementById('export-progress-container').style.display = 'none';
        document.getElementById('export-progress-text').style.display = 'none';
    }

    async init() {
        try {
            this.showLoading('Initializing...');
            await ffmpegHandler.init();
            this.hideLoading();
        } catch (error) {
            console.error(error);
            this.hideLoading();
            this.showToast('FFmpeg failed. Try Chrome/Edge.');
        }
    }

    initCaptionPanel() {
        const panel = document.getElementById('caption-style-panel');
        const posButtons = panel.querySelectorAll('.pos-btn');
        const fontColorInput = document.getElementById('caption-font-color');
        const bgColorInput = document.getElementById('caption-bg-color');
        const fontSizeInput = document.getElementById('caption-font-size');
        const fontSizeVal = document.getElementById('caption-size-val');
        const captionTextInput = document.getElementById('caption-text-edit');

        // Listen for caption selection
        window.addEventListener('clip-selected', (e) => {
            if (e.detail.type === 'caption') {
                panel.style.display = 'block';
                const clip = e.detail.clip;
                const style = clip.style || {};
                
                // Update panel values
                captionTextInput.value = clip.text || '';
                fontColorInput.value = style.color || '#ffffff';
                bgColorInput.value = style.backgroundColor || '#000000';
                fontSizeInput.value = style.fontSize || 24;
                fontSizeVal.textContent = style.fontSize || 24;
                
                posButtons.forEach(btn => {
                    btn.classList.toggle('active', btn.dataset.pos === (style.position || 'bottom'));
                });
            } else {
                panel.style.display = 'none';
            }
        });

        // Caption text editing
        captionTextInput.oninput = () => {
            if (this.timeline.selectedClip && this.timeline.selectedType === 'caption') {
                this.project.updateClip('caption', this.timeline.selectedClip.id, { text: captionTextInput.value });
                this.updateCaptionOverlay();
                this.timeline.render();
                this.preview.draw();
            }
        };

        // Position buttons
        posButtons.forEach(btn => {
            btn.onclick = () => {
                posButtons.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.updateSelectedCaptionStyle({ position: btn.dataset.pos });
            };
        });

        // Font color
        fontColorInput.oninput = () => {
            this.updateSelectedCaptionStyle({ color: fontColorInput.value });
        };

        // Background color
        bgColorInput.oninput = () => {
            this.updateSelectedCaptionStyle({ backgroundColor: bgColorInput.value });
        };

        // Font size
        fontSizeInput.oninput = () => {
            fontSizeVal.textContent = fontSizeInput.value;
            this.updateSelectedCaptionStyle({ fontSize: parseInt(fontSizeInput.value) });
        };
    }

    updateSelectedCaptionStyle(changes) {
        if (!this.timeline.selectedClip || this.timeline.selectedType !== 'caption') return;
        
        const clip = this.timeline.selectedClip;
        const newStyle = { ...(clip.style || {}), ...changes };
        
        this.project.updateClip('caption', clip.id, { style: newStyle });
        this.preview.draw();
    }

    // ========== FOCUS MODE (Merged Fullscreen + Collapse) ==========
    initFocusMode() {
        const focusBtn = document.getElementById('collapse-timeline-btn');
        if (!focusBtn) return;
        
        this.isFocusMode = false;
        this.focusFooterTimeout = null;
        this.focusFooter = document.getElementById('focus-footer');
        
        // Main toggle button
        focusBtn.onclick = () => this.toggleFocusMode();
        
        // Exit button in footer
        const exitBtn = document.getElementById('focus-exit');
        if (exitBtn) exitBtn.onclick = () => this.toggleFocusMode();
        
        // Focus mode playback controls
        const focusPlayPause = document.getElementById('focus-play-pause');
        const focusPrev = document.getElementById('focus-prev-frame');
        const focusNext = document.getElementById('focus-next-frame');
        
        if (focusPlayPause) focusPlayPause.onclick = () => this.togglePlay();
        if (focusPrev) focusPrev.onclick = () => this.seek(elements.videoPreview.currentTime - (1/30));
        if (focusNext) focusNext.onclick = () => this.seek(elements.videoPreview.currentTime + (1/30));
        
        // Activity listeners for auto-hide footer
        document.addEventListener('mousemove', () => this.onFocusActivity());
        document.addEventListener('keydown', () => this.onFocusActivity());
    }

    toggleFocusMode() {
        this.isFocusMode = !this.isFocusMode;
        document.body.classList.toggle('timeline-collapsed', this.isFocusMode);
        
        // Update button icon
        const focusBtn = document.getElementById('collapse-timeline-btn');
        const icon = this.isFocusMode 
            ? '<path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/>'  // collapse/exit icon
            : '<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>';  // expand/fullscreen icon
        if (focusBtn) {
            focusBtn.querySelector('svg').innerHTML = icon;
            focusBtn.title = this.isFocusMode ? 'Exit Focus Mode' : 'Focus Mode';
        }
        
        if (this.isFocusMode) {
            this.showFocusFooter();
        }
        
        // Force timeline re-render when exiting
        if (!this.isFocusMode && this.timeline) {
            requestAnimationFrame(() => {
                this.timeline.render();
            });
        }
    }

    onFocusActivity() {
        if (!this.isFocusMode) return;
        
        this.showFocusFooter();
        
        clearTimeout(this.focusFooterTimeout);
        this.focusFooterTimeout = setTimeout(() => {
            this.hideFocusFooter();
        }, 2000);
    }

    showFocusFooter() {
        if (this.focusFooter) {
            this.focusFooter.classList.add('visible');
            // Sync timestamp
            const focusTimestamp = document.getElementById('focus-timestamp');
            if (focusTimestamp && elements.timestamp) {
                focusTimestamp.textContent = elements.timestamp.textContent;
            }
        }
    }

    hideFocusFooter() {
        if (this.focusFooter) {
            this.focusFooter.classList.remove('visible');
        }
    }

    // ========== DRAGGABLE CAPTIONS ==========
    initCaptionDrag() {
        const canvas = elements.previewCanvas;
        if (!canvas) return;
        
        // Create caption overlay for dragging
        this.captionOverlay = document.createElement('div');
        this.captionOverlay.className = 'caption-drag-overlay';
        this.captionOverlay.style.display = 'none';
        canvas.parentElement.appendChild(this.captionOverlay);
        
        // Subscribe to project changes to update overlay
        this.project.subscribe(({ type }) => {
            if (type === 'playhead-moved') {
                this.updateCaptionOverlay();
            }
        });
        
        // Listen for clip selection from timeline
        window.addEventListener('clip-selected', () => {
            this.updateCaptionOverlay();
        });
        
        // Drag handling
        let isDragging = false;
        let startX, startY;
        
        this.captionOverlay.addEventListener('mousedown', (e) => {
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            e.preventDefault();
        });
        
        document.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            
            const canvas = elements.previewCanvas;
            const canvasRect = canvas.getBoundingClientRect();
            const parentRect = canvas.parentElement.getBoundingClientRect();
            
            // Calculate canvas offset within parent
            const canvasOffsetX = canvasRect.left - parentRect.left;
            const canvasOffsetY = canvasRect.top - parentRect.top;
            
            // Calculate position as percentage of canvas
            const x = ((e.clientX - canvasRect.left) / canvasRect.width) * 100;
            const y = ((e.clientY - canvasRect.top) / canvasRect.height) * 100;
            
            // Clamp to canvas bounds (0-100%)
            const clampedX = Math.max(0, Math.min(100, x));
            const clampedY = Math.max(0, Math.min(100, y));
            
            // Update overlay position using pixels with canvas offset
            const pixelX = canvasOffsetX + (clampedX / 100) * canvasRect.width;
            const pixelY = canvasOffsetY + (clampedY / 100) * canvasRect.height;
            this.captionOverlay.style.left = `${pixelX}px`;
            this.captionOverlay.style.top = `${pixelY}px`;
            this.captionOverlay.style.transform = 'translate(-50%, -50%)';
            
            // Store for use on mouseup
            this._pendingCaptionPos = { x: clampedX, y: clampedY };
        });
        
        document.addEventListener('mouseup', () => {
            if (!isDragging) return;
            isDragging = false;
            
            if (this._pendingCaptionPos && this.timeline.selectedClip && this.timeline.selectedType === 'caption') {
                this.updateSelectedCaptionStyle({
                    position: 'custom',
                    x: this._pendingCaptionPos.x,
                    y: this._pendingCaptionPos.y
                });
                this._pendingCaptionPos = null;
            }
        });
    }

    updateCaptionOverlay() {
        if (!this.captionOverlay) return;
        
        const clip = this.timeline.selectedClip;
        const type = this.timeline.selectedType;
        const playhead = this.project.playhead;
        
        // Only show for selected caption at playhead
        if (!clip || type !== 'caption' || playhead < clip.start || playhead > clip.end) {
            this.captionOverlay.style.display = 'none';
            return;
        }
        
        const style = clip.style || {};
        this.captionOverlay.textContent = clip.text || 'Caption';
        this.captionOverlay.style.display = 'block';
        this.captionOverlay.style.color = style.color || '#ffffff';
        this.captionOverlay.style.fontSize = `${style.fontSize || 24}px`;
        
        // Get canvas position relative to its parent
        const canvas = elements.previewCanvas;
        const canvasRect = canvas.getBoundingClientRect();
        const parentRect = canvas.parentElement.getBoundingClientRect();
        
        // Calculate canvas offset within parent
        const canvasOffsetX = canvasRect.left - parentRect.left;
        const canvasOffsetY = canvasRect.top - parentRect.top;
        
        // Position based on style
        if (style.position === 'custom' && style.x !== undefined && style.y !== undefined) {
            // Calculate pixel position from percentage of canvas + offset
            const pixelX = canvasOffsetX + (style.x / 100) * canvasRect.width;
            const pixelY = canvasOffsetY + (style.y / 100) * canvasRect.height;
            this.captionOverlay.style.left = `${pixelX}px`;
            this.captionOverlay.style.top = `${pixelY}px`;
            this.captionOverlay.style.transform = 'translate(-50%, -50%)';
        } else {
            // Default positions - centered horizontally on canvas
            const centerX = canvasOffsetX + canvasRect.width / 2;
            this.captionOverlay.style.left = `${centerX}px`;
            this.captionOverlay.style.transform = 'translateX(-50%)';
            
            if (style.position === 'top') {
                const topY = canvasOffsetY + canvasRect.height * 0.1;
                this.captionOverlay.style.top = `${topY}px`;
            } else if (style.position === 'center') {
                const centerY = canvasOffsetY + canvasRect.height / 2;
                this.captionOverlay.style.top = `${centerY}px`;
                this.captionOverlay.style.transform = 'translate(-50%, -50%)';
            } else {
                const bottomY = canvasOffsetY + canvasRect.height * 0.85;
                this.captionOverlay.style.top = `${bottomY}px`;
            }
        }
    }
}

const app = new App();
window.app = app;
app.init();
export default app;
