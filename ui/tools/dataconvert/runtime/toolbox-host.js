(() => {
    const pending = new Map();
    const dropListeners = new Set();
    const dragListeners = new Set();
    const subscribe = (list, callback) => {
        list.add(callback);
        return () => list.delete(callback);
    };
    let port, sequence = 0, connected;
    const api = {
        ready: new Promise(resolve => { connected = resolve; }),
        theme: window.__ccConverterTheme,
        capabilities: {},
        locale: 'zh-CN',
        copy: text => invoke('copy', text),
        clipboard: { readText: () => invoke('clipboard.readText') },
        storage: { get: key => invoke('storage.get', key), set: (key, value) => invoke('storage.set', key, value) },
        fileTransfer: {
            beginSave: options => invoke('file.beginSave', options),
            read: (id, offset, length) => invoke('file.read', id, offset, length),
            write: (id, offset, chunk) => invoke('file.write', id, offset, chunk),
            finish: id => invoke('file.finish', id),
            cancel: id => invoke('file.cancel', id),
            onDrop: callback => subscribe(dropListeners, callback),
            onDragState: callback => subscribe(dragListeners, callback),
        },
    };
    async function invoke(method, ...args) {
        await api.ready;
        const id = ++sequence;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                pending.delete(id);
                reject(new Error('等待工具箱宿主响应超时'));
            }, 120000);
            pending.set(id, { resolve, reject, timer });
            port.postMessage({ id, method, args });
        });
    }
    window.addEventListener('message', function connect(event) {
        if (event.source !== parent || event.data?.type !== 'cc-converter-connected' || !event.ports.length) return;
        window.removeEventListener('message', connect);
        port = event.ports[0];
        const { capabilities, locale, theme } = event.data;
        Object.assign(api, { capabilities, locale, theme });
        if (capabilities.clipboardImageRead) api.clipboard.readImage = () => invoke('clipboard.readImage');
        port.onmessage = ({ data }) => {
            if (data.type === 'theme') {
                api.theme = data.theme;
                window.dispatchEvent(new CustomEvent('dbx-plugin-env', { detail: { theme: data.theme } }));
            } else if (data.type === 'drop') {
                for (const listener of dropListeners) listener(data.files, data.detail);
            } else if (data.type === 'drag') {
                for (const listener of dragListeners) listener(data.dragging);
            } else {
                const request = pending.get(data.id);
                if (!request) return;
                pending.delete(data.id);
                clearTimeout(request.timer);
                if (data.error) request.reject(new Error(data.error));
                else request.resolve(data.result);
            }
        };
        connected();
    });
    window.dbxPlugin = api;
    document.documentElement.dataset.toolboxFrame = '';
    parent.postMessage('cc-converter-connect', '*');
    window.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.code === 'KeyK' && !event.isComposing) {
            event.preventDefault();
            event.stopImmediatePropagation();
            void invoke('searchTools').catch(() => {});
        }
    }, true);
})();
