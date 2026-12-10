(() => {
    const pending = new Map();
    let port, sequence = 0, connected;
    const boot = window.__ccDiagramBoot;
    const api = {
        toolbox: true,
        ready: new Promise(resolve => { connected = resolve; }),
        locale: boot.locale,
        theme: boot.theme,
        readAsset: path => invoke('asset', path).then(asset => {
            if (!asset.bytes) return asset;
            const bytes = new Uint8Array(asset.bytes);
            let binary = '';
            for (let at = 0; at < bytes.length; at += 0x8000) {
                binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
            }
            return { dataBase64: btoa(binary), contentType: asset.contentType };
        }),
        saveFile: (options, bytes) => invoke('save', options, bytes),
        copy: text => invoke('copy', text),
        request(method, args) {
            if (method === 'host.setCloseGuard') return invoke('setGuard', args?.enabled);
            if (method === 'host.getContext') return Promise.resolve({});
            return Promise.reject(new Error('此绘图面板使用会话内设置'));
        },
    };

    function applyTheme(theme) {
        api.theme = theme;
        const root = document.documentElement;
        root.dataset.dbxTheme = theme.appearance;
        root.style.colorScheme = theme.appearance;
        for (const [name, value] of Object.entries(theme.tokens)) root.style.setProperty(name, value);
    }

    async function invoke(method, ...args) {
        await api.ready;
        const id = ++sequence;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                pending.delete(id);
                reject(new Error('等待绘图宿主响应超时'));
            }, 120000);
            pending.set(id, { resolve, reject, timer });
            port.postMessage({ id, method, args });
        });
    }

    window.addEventListener('message', function connect(event) {
        if (event.source !== parent || event.data?.type !== 'cc-diagram-connected' || !event.ports.length) return;
        window.removeEventListener('message', connect);
        port = event.ports[0];
        api.locale = event.data.locale;
        applyTheme(event.data.theme);
        port.onmessage = ({ data }) => {
            if (data.type === 'theme') {
                applyTheme(data.theme);
                document.dispatchEvent(new CustomEvent('dbx-plugin-env', { detail: data }));
                return;
            }
            const waiter = pending.get(data.id);
            if (!waiter) return;
            pending.delete(data.id);
            clearTimeout(waiter.timer);
            if (data.error) waiter.reject(new Error(data.error));
            else waiter.resolve(data.result);
        };
        connected();
    });
    window.dbxPlugin = api;
    applyTheme(boot.theme);
    parent.postMessage('cc-diagram-connect', '*');
    window.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.code === 'KeyK' && !event.isComposing) {
            event.preventDefault();
            event.stopImmediatePropagation();
            void invoke('searchTools').catch(() => {});
        }
    }, true);
})();
