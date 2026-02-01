/**
 * Media Library Component for Antigravity Video Editor v2.0
 */

export class MediaLibrary {
    constructor(containerId, onAddClip) {
        this.container = document.getElementById(containerId);
        this.onAddClip = onAddClip;
        this.items = [];
        this.init();
    }

    init() {
        this.container.innerHTML = `
            <div class="media-library">
                <div class="library-header">
                    <h2>Media Library</h2>
                    <button class="icon-button" id="import-media-btn" title="Import Media">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
                    </button>
                    <input type="file" id="media-file-input" hidden multiple accept="video/*,audio/*" />
                </div>
                <div class="library-content" id="library-items">
                    <div class="empty-library">
                        <p>No media imported.</p>
                        <span>Click + to add files</span>
                    </div>
                </div>
            </div>
        `;

        this.itemsContainer = document.getElementById('library-items');
        this.fileInput = document.getElementById('media-file-input');
        this.importBtn = document.getElementById('import-media-btn');

        this.importBtn.onclick = () => this.fileInput.click();
        this.fileInput.onchange = (e) => this.handleFileSelect(e);
        
        // Add basic CSS for library
        if (!document.getElementById('media-library-styles')) {
            const style = document.createElement('style');
            style.id = 'media-library-styles';
            style.textContent = `
                .media-library { display: flex; flex-direction: column; height: 100%; border-right: 1px solid var(--glass-border); background: rgba(0,0,0,0.1); }
                .library-header { 
                    padding: 16px; 
                    display: flex; 
                    justify-content: space-between; 
                    align-items: center; 
                    border-bottom: 1px solid var(--glass-border); 
                }
                .library-header h2 { font-size: 11px; margin: 0; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 1px; }
                
                .icon-button { 
                    width: 32px; 
                    height: 32px; 
                    border-radius: 8px; 
                    border: 1px solid var(--glass-border); 
                    background: var(--glass-bg); 
                    color: var(--text-primary); 
                    display: flex; 
                    align-items: center; 
                    justify-content: center; 
                    cursor: pointer; 
                    transition: all 0.2s ease;
                    padding: 0;
                    flex-shrink: 0;
                }
                .icon-button:hover { 
                    background: var(--glass-bg-hover); 
                    border-color: var(--accent-lime); 
                    color: var(--accent-lime);
                }
                .icon-button svg { width: 18px; height: 18px; }

                .library-content { flex: 1; overflow-y: auto; padding: 12px; display: grid; grid-template-columns: 1fr; gap: 10px; }
                .empty-library { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; color: var(--text-tertiary); font-size: 12px; text-align: center; gap: 8px; }
                
                .media-item { 
                    background: rgba(255,255,255,0.02); 
                    border-radius: 12px; 
                    padding: 10px; 
                    cursor: grab; 
                    display: flex; 
                    gap: 12px; 
                    align-items: center; 
                    border: 1px solid rgba(255,255,255,0.03); 
                    transition: all 0.2s ease; 
                }
                .media-item:hover { 
                    background: rgba(255,255,255,0.05); 
                    border-color: var(--accent-lime); 
                }
                .media-thumb { 
                    width: 48px; 
                    height: 32px; 
                    background: #000; 
                    border-radius: 6px; 
                    display: flex; 
                    align-items: center; 
                    justify-content: center; 
                    overflow: hidden; 
                    border: 1px solid rgba(255,255,255,0.1);
                }
                .media-thumb img { width: 100%; height: 100%; object-fit: cover; }
                .media-thumb span { font-size: 14px; }
                .media-info { flex: 1; min-width: 0; }
                .media-name { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; margin-bottom: 2px; }
                .media-meta { font-size: 10px; color: var(--text-tertiary); text-transform: uppercase; }
            `;
            document.head.appendChild(style);
        }
    }

    async handleFileSelect(e) {
        const files = Array.from(e.target.files);
        for (const file of files) {
            await this.addFile(file);
        }
        this.fileInput.value = ''; // Reset
    }

    async addFile(file) {
        const type = file.type.startsWith('video/') ? 'video' : 'audio';
        const id = 'media_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
        
        let thumbnail = '';
        let duration = 0;

        if (type === 'video') {
            const result = await this.getVideoMetadata(file);
            thumbnail = result.thumbnail;
            duration = result.duration;
        } else {
            duration = await this.getAudioDuration(file);
        }

        const item = { id, file, type, thumbnail, duration, name: file.name };
        this.items.push(item);
        this.render();
    }

    getVideoMetadata(file) {
        return new Promise((resolve) => {
            const video = document.createElement('video');
            video.preload = 'metadata';
            video.src = URL.createObjectURL(file);
            video.onloadedmetadata = () => {
                const duration = video.duration;
                video.currentTime = Math.min(1, duration / 2); // Capture mid-frame or 1s
                video.onseeked = () => {
                    const canvas = document.createElement('canvas');
                    canvas.width = 160;
                    canvas.height = 90;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                    const thumbnail = canvas.toDataURL('image/jpeg', 0.7);
                    URL.revokeObjectURL(video.src);
                    resolve({ duration, thumbnail });
                };
            };
        });
    }

    getAudioDuration(file) {
        return new Promise((resolve) => {
            const audio = new Audio();
            audio.src = URL.createObjectURL(file);
            audio.onloadedmetadata = () => {
                const duration = audio.duration;
                URL.revokeObjectURL(audio.src);
                resolve(duration);
            };
        });
    }

    render() {
        if (this.items.length === 0) {
            this.itemsContainer.innerHTML = `
                <div class="empty-library">
                    <p>No media imported.</p>
                    <span>Click + to add files</span>
                </div>
            `;
            return;
        }

        this.itemsContainer.innerHTML = '';
        this.items.forEach(item => {
            const el = document.createElement('div');
            el.className = 'media-item';
            el.draggable = true;
            
            const thumbHtml = item.type === 'video' 
                ? `<img src="${item.thumbnail}" />`
                : `<span>${item.type === 'audio' ? '🎵' : '📄'}</span>`;

            // BUG-017: Use textContent for name to avoid XSS
            const thumbDiv = document.createElement('div');
            thumbDiv.className = 'media-thumb';
            thumbDiv.innerHTML = thumbHtml;

            const infoDiv = document.createElement('div');
            infoDiv.className = 'media-info';
            
            const nameSpan = document.createElement('span');
            nameSpan.className = 'media-name';
            nameSpan.textContent = item.name;

            const metaSpan = document.createElement('span');
            metaSpan.className = 'media-meta';
            metaSpan.textContent = `${this.formatTime(item.duration)} • ${item.type}`;

            infoDiv.appendChild(nameSpan);
            infoDiv.appendChild(metaSpan);
            
            el.appendChild(thumbDiv);
            el.appendChild(infoDiv);

            el.ondragstart = (e) => this.handleDragStart(e, item);
            this.itemsContainer.appendChild(el);
        });
    }

    handleDragStart(e, item) {
        e.dataTransfer.setData('application/json', JSON.stringify({
            mediaId: item.id,
            type: item.type,
            duration: item.duration,
            name: item.name
        }));
        // We can't easily pass the File object via dataTransfer, 
        // so we'll store the current dragging item globally or in the library.
        window._draggingMedia = item;
    }

    formatTime(seconds) {
        const m = Math.floor(seconds / 60);
        const s = Math.floor(seconds % 60);
        return `${m}:${s.toString().padStart(2, '0')}`;
    }
}
