const path = require("path");
const store = require("./store.js");
const config = LiteLoader.api.config.get("LiteLoader", require("../common/static/config.json"));

function topologicalSort(plugins) {
    const sorted = {};
    const visited = new Set();
    const visiting = new Set();
    const visit = (slug) => {
        if (visited.has(slug)) return;
        if (visiting.has(slug)) return;
        const plugin = plugins[slug];
        if (!plugin) return;
        visiting.add(slug);
        (plugin.manifest.dependencies ?? []).forEach(visit);
        visiting.delete(slug);
        visited.add(slug);
        sorted[slug] = plugin;
    };
    Object.keys(plugins).forEach(visit);
    return sorted;
}

function getPluginInstance(plugin) {
    // manifest 来自第三方，字段可能缺失或类型不对。
    // 逐项兜底，避免一个不合规的插件让整个加载流程抛错。
    const platform = plugin.manifest.platform;
    const compatible = Array.isArray(platform) && platform.includes(LiteLoader.os.platform);
    // path.data 由本体初始化时写入；异常缺失时退回插件目录，保证路径始终可构造。
    const data_root = typeof LiteLoader.path.data === "string" ? LiteLoader.path.data : plugin.path;
    const slug = plugin.manifest.slug;
    return {
        manifest: plugin.manifest,
        incompatible: !compatible,
        disabled: config.disabled_plugins.includes(slug),
        path: {
            plugin: plugin.path,
            data: path.join(data_root, slug),
            injects: {
                main: plugin.manifest?.injects?.main ? path.join(plugin.path, plugin.manifest.injects.main) : null,
                preload: plugin.manifest?.injects?.preload ? path.join(plugin.path, plugin.manifest.injects.preload) : null,
                renderer: plugin.manifest?.injects?.renderer ? path.join(plugin.path, plugin.manifest.injects.renderer) : null
            }
        }
    };
}

exports.loadAllPlugins = () => {
    if (config.enable_plugins) {
        const dependencies = new Set();
        const plugins = {};
        // 加载插件信息
        for (const plugin of store.scanPluginDirectory()) {
            // slug 是插件在本体中的唯一标识，缺失则无法挂载；跳过并记录，不影响其他插件。
            if (!plugin.manifest?.slug || typeof plugin.manifest.slug !== "string") {
                console.error(`[Loader] 跳过缺少 slug 的插件: ${plugin.path}`);
                continue;
            }
            try {
                plugin.manifest.dependencies?.forEach(slug => dependencies.add(slug));
                plugins[plugin.manifest.slug] = getPluginInstance(plugin);
            }
            catch (error) {
                console.error(`[Loader] 跳过无法加载的插件 ${plugin.manifest.slug}:`, error?.message ?? error);
            }
        }
        LiteLoader.plugins = topologicalSort(plugins);
    }
}
