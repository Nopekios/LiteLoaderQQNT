const { ipcRenderer, contextBridge, webUtils } = require("electron");

const sendSync = (method, args) => ipcRenderer.sendSync("LiteLoader.LiteLoader.LiteLoader", method, args);
const exposeInMainWorld = (key, value) => contextBridge.executeInMainWorld({
    func: key => key in globalThis,
    args: [key]
}) || contextBridge.exposeInMainWorld(key, value);

// File.path 自 Electron 32 起已被移除，而 QQ 9.9.38 用的是 Electron 40。
// webUtils.getPathForFile 只能在 preload 侧调用，所以由这里换成真实路径，
// 再把字符串交给主进程；渲染层只需把 File 对象递进来。
// 取不到路径时返回 null，让渲染层给出明确提示而不是静默失败。
function resolveFilePath(file) {
    try {
        if (!file) return null;
        const filePath = webUtils.getPathForFile(file);
        return typeof filePath === "string" && filePath ? filePath : null;
    } catch (error) {
        return null;
    }
}

module.exports.LiteLoader = {
    ...sendSync([], []),
    api: {
        config: {
            get: async (...args) => sendSync(["api", "config", "get"], args),
            set: async (...args) => sendSync(["api", "config", "set"], args)
        },
        plugin: {
            install: async (...args) => sendSync(["api", "plugin", "install"], args),
            installFile: async (file) => {
                const filePath = resolveFilePath(file);
                if (!filePath) return null;
                return sendSync(["api", "plugin", "install"], [filePath]);
            },
            delete: async (...args) => sendSync(["api", "plugin", "delete"], args),
            disable: async (...args) => sendSync(["api", "plugin", "disable"], args)
        },
        openExternal: async (...args) => sendSync(["api", "openExternal"], args),
        openPath: async (...args) => sendSync(["api", "openPath"], args)
    }
}

exposeInMainWorld("LiteLoader", module.exports.LiteLoader);