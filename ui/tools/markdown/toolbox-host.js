(() => {
    const boot = window.__ccMarkdownBoot;
    const pending = new Map();
    let port, sequence = 0, connect;
    const ready = new Promise(resolve => { connect = resolve; });

    async function request(method, params = {}, options = {}) {
        await ready;
        const id = ++sequence;
        const timeoutMs = Math.min(120000, Math.max(1000, Number(options.timeoutMs) || 30000));
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                pending.delete(id);
                reject(new Error('等待 Markdown 宿主操作超时'));
            }, timeoutMs + 1000);
            pending.set(id, { resolve, reject, timer });
            port.postMessage({ id, method, params, timeoutMs });
        });
    }

    function theme(value) {
        const root = document.documentElement;
        root.dataset.ccMarkdownTheme = value.appearance;
        for (const [name, color] of Object.entries(value.tokens)) root.style.setProperty(name, color);
        window.dispatchEvent(new Event('cc-markdown-theme'));
    }
    theme(boot.theme);
    if (boot.native) window.dbxPlugin = { ready, invoke: request, copy: text => request('toolCopy', { text }) };

    window.addEventListener('message', function connected(event) {
        if (event.source !== parent || event.data?.type !== 'cc-markdown-connected' || !event.ports.length) return;
        window.removeEventListener('message', connected);
        port = event.ports[0];
        theme(event.data.theme);
        port.onmessage = ({ data }) => {
            if (data.type === 'theme') {
                theme(data.theme);
            } else if (data.type === 'flush' || data.type === 'flush-and-ack') {
                const done = () => { if (data.type === 'flush-and-ack') port.postMessage({ type: 'flushed' }); };
                window.dispatchEvent(new CustomEvent('cc-markdown-flush', { detail: done }));
            } else {
                const waiter = pending.get(data.id);
                if (!waiter) return;
                pending.delete(data.id);
                clearTimeout(waiter.timer);
                if (data.error) waiter.reject(new Error(data.error));
                else waiter.resolve(data.result);
            }
        };
        connect();
    });
    parent.postMessage('cc-markdown-connect', '*');
    window.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.code === 'KeyK' && !event.isComposing) {
            event.preventDefault();
            event.stopImmediatePropagation();
            void request('toolSearch').catch(() => {});
        }
    }, true);
})();
