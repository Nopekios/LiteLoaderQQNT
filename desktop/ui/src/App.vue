<script setup>
import { computed, onMounted, ref } from "vue";

const scanning = ref(true);
const probe = ref(null);
const scanError = ref("");

/** 正在执行的动作：null / installing / restoring */
const busy = ref(null);
/** 动作结果：null 或 { outcome, title/detail/steps } 或 { outcome:"failed", what/safe/next/steps } */
const outcome = ref(null);

function tauriInvoke(cmd, args) {
    const tauri = globalThis.__TAURI__;
    if (!tauri?.core?.invoke) {
        throw new Error("当前不在桌面程序环境中运行，无法操作 QQ。");
    }
    return tauri.core.invoke(cmd, args);
}

async function scan() {
    scanning.value = true;
    scanError.value = "";
    try {
        probe.value = await tauriInvoke("probe");
    } catch (e) {
        scanError.value = String(e?.message ?? e);
    } finally {
        scanning.value = false;
    }
}

async function runAction(cmd) {
    busy.value = cmd;
    outcome.value = null;
    try {
        outcome.value = await tauriInvoke(cmd);
    } catch (e) {
        outcome.value = {
            outcome: "failed",
            what: String(e?.message ?? e),
            safe: "QQ 没有被这次操作改动。",
            next: "请重试；如果连续失败，把这条信息发给维护者。",
            steps: [],
        };
    } finally {
        busy.value = null;
        // 动作结束后刷新状态，让界面反映最新真实情况
        await scan();
    }
}

onMounted(scan);

const current = computed(() => probe.value?.current ?? null);
const allVersions = computed(() => probe.value?.all_versions ?? []);
const qqRunning = computed(() => probe.value?.qq_running === true);
const explicitRoot = computed(() => probe.value?.explicit_root ?? null);
const triedRoots = computed(() => probe.value?.tried_roots ?? []);

/** 界面状态机。 */
const viewState = computed(() => {
    if (scanning.value && !probe.value) return "scanning";
    if (scanError.value) return "error";
    if (!probe.value) return "error";
    if (!current.value) return "not_found";
    if (!current.value.shadow_exists) return "not_installed";
    return current.value.shadow_ours ? "installed" : "foreign";
});

/** 安装记录还留在旧版本目录里 —— QQ 升级后的典型表现。 */
const staleVersions = computed(() => {
    if (!current.value) return [];
    return allVersions.value.filter(
        (v) => v.shadow_exists && v.shadow_ours && v.resources !== current.value.resources,
    );
});

const stepIcon = (s) =>
    ({ ok: "✓", running: "·", failed: "✕", skipped: "–", pending: "·" })[s.status] ?? "·";
</script>

<template>
    <div class="app">
        <header class="head">
            <div class="brand">
                <div class="logo">LL</div>
                <div>
                    <h1>LiteLoaderQQNT</h1>
                    <p class="sub">QQNT 插件加载器 · 安装与自检</p>
                </div>
            </div>
            <button class="btn ghost" :disabled="scanning || busy" @click="scan">
                {{ scanning ? "检查中…" : "重新检查" }}
            </button>
        </header>

        <main class="body">
            <!-- 扫描中 -->
            <section v-if="viewState === 'scanning'" class="card center">
                <div class="spinner"></div>
                <p class="lead">正在检查 QQ 安装位置…</p>
                <p class="dim">不会修改任何文件</p>
            </section>

            <!-- 探测出错 -->
            <section v-else-if="viewState === 'error'" class="card">
                <div class="state-head err">
                    <span class="dot err"></span>
                    <h2>检查失败</h2>
                </div>
                <p class="lead"><b>发生了什么：</b>{{ scanError }}</p>
                <p class="dim"><b>数据安全：</b>没有对 QQ 做任何改动。</p>
                <p class="dim"><b>下一步：</b>确认程序是从桌面程序启动，而不是浏览器预览。</p>
                <button class="btn" @click="scan">重新检查</button>
            </section>

            <!-- 找不到 QQ -->
            <section v-else-if="viewState === 'not_found'" class="card">
                <div class="state-head warn">
                    <span class="dot warn"></span>
                    <h2>没有找到 QQ 安装</h2>
                </div>
                <p class="lead">已尝试以下位置：</p>
                <ul class="pathlist">
                    <li v-for="p in triedRoots" :key="p" class="mono">{{ p }}</li>
                </ul>
                <p v-if="explicitRoot" class="dim">
                    当前已通过环境变量 <code class="mono">LITELOADERQQNT_QQ_ROOT</code>
                    指定目录，只会在这个目录下查找，不会回落到其他位置。
                </p>
                <p class="dim">
                    下一步：确认已安装 Windows 版 QQNT；如果 QQ 装在别处，请设置环境变量
                    <code class="mono">LITELOADERQQNT_QQ_ROOT</code> 指向 QQ 安装根目录。
                </p>
                <button class="btn" @click="scan">重新检查</button>
            </section>

            <!-- 主状态 -->
            <template v-else>
                <!-- 动作结果 -->
                <section v-if="outcome" class="card" :class="outcome.outcome === 'failed' ? 'bad' : 'good'">
                    <div class="state-head" :class="outcome.outcome === 'failed' ? 'err' : 'ok'">
                        <span class="dot" :class="outcome.outcome === 'failed' ? 'err' : 'ok'"></span>
                        <h2>{{ outcome.outcome === "failed" ? "操作未完成" : outcome.title }}</h2>
                    </div>

                    <template v-if="outcome.outcome === 'failed'">
                        <dl class="three">
                            <dt>发生了什么</dt><dd>{{ outcome.what }}</dd>
                            <dt>数据安全</dt><dd>{{ outcome.safe }}</dd>
                            <dt>下一步</dt><dd>{{ outcome.next }}</dd>
                        </dl>
                    </template>
                    <p v-else class="lead">{{ outcome.detail }}</p>

                    <ul v-if="outcome.steps?.length" class="steps">
                        <li v-for="(s, i) in outcome.steps" :key="i" :class="s.status">
                            <span class="icon">{{ stepIcon(s) }}</span>
                            <span class="stitle">{{ s.title }}</span>
                            <span v-if="s.detail" class="sdetail mono">{{ s.detail }}</span>
                        </li>
                    </ul>
                </section>

                <section class="card">
                    <div class="state-head" :class="{ ok: viewState === 'installed', warn: viewState === 'foreign' }">
                        <span class="dot" :class="{ ok: viewState === 'installed', warn: viewState === 'foreign' }"></span>
                        <h2>
                            {{ viewState === "installed" ? "已生效" : viewState === "foreign" ? "检测到未知加载器" : "未安装" }}
                        </h2>
                    </div>

                    <dl class="facts">
                        <div class="fact">
                            <dt>QQ 版本</dt>
                            <dd class="mono">{{ current.version }}</dd>
                        </div>
                        <div class="fact">
                            <dt>安装位置</dt>
                            <dd class="mono break">{{ current.resources }}</dd>
                        </div>
                        <div class="fact">
                            <dt>影子包</dt>
                            <dd :class="current.shadow_exists ? 'ok-text' : 'dim'">
                                <template v-if="!current.shadow_exists">不存在</template>
                                <template v-else-if="current.shadow_ours">已写入（本工具）</template>
                                <template v-else>已存在，但不是本工具生成的</template>
                            </dd>
                        </div>
                        <div class="fact">
                            <dt>QQ 进程</dt>
                            <dd :class="qqRunning ? 'warn-text' : 'dim'">
                                {{ qqRunning ? "正在运行" : "未运行" }}
                            </dd>
                        </div>
                    </dl>

                    <p v-if="qqRunning" class="note warn-note">
                        QQ 正在运行。安装或还原前需要先完全退出 QQ
                        （托盘图标右键 → 退出，不是关闭窗口）。
                    </p>

                    <div class="btn-row">
                        <button
                            v-if="viewState === 'not_installed'"
                            class="btn"
                            :disabled="busy || qqRunning"
                            @click="runAction('install')"
                        >
                            {{ busy === "install" ? "安装中…" : "安装" }}
                        </button>

                        <button
                            v-if="viewState === 'installed'"
                            class="btn"
                            :disabled="busy || qqRunning"
                            @click="runAction('restore')"
                        >
                            {{ busy === "restore" ? "还原中…" : "还原成原版" }}
                        </button>
                        <button
                            v-if="viewState === 'installed'"
                            class="btn ghost"
                            :disabled="busy || qqRunning"
                            @click="runAction('install')"
                        >
                            {{ busy === "install" ? "重装中…" : "重新安装" }}
                        </button>

                        <button
                            v-if="viewState === 'foreign'"
                            class="btn"
                            :disabled="busy || qqRunning"
                            @click="runAction('install')"
                        >
                            替换为本工具的加载器
                        </button>
                    </div>

                    <p v-if="qqRunning" class="dim small">
                        按钮已禁用，因为 QQ 正在运行。
                    </p>
                </section>

                <!-- 旧版本残留 -->
                <section v-if="staleVersions.length" class="card">
                    <div class="state-head warn">
                        <span class="dot warn"></span>
                        <h3>旧版本目录里还有影子包</h3>
                    </div>
                    <p class="dim">
                        QQ 升级后会新建版本目录。以下旧版本里的加载器不会再被加载，但文件仍然存在。
                        下次安装到新版本时会自动清理。
                    </p>
                    <ul class="pathlist">
                        <li v-for="v in staleVersions" :key="v.resources">
                            <span class="mono">{{ v.version }}</span>
                            <span class="dim mono break">{{ v.resources }}</span>
                        </li>
                    </ul>
                </section>

                <!-- 全部版本列表 -->
                <section class="card">
                    <h3 class="section-title">版本目录（共 {{ allVersions.length }} 个）</h3>
                    <ul class="pathlist">
                        <li v-for="v in allVersions" :key="v.resources">
                            <span class="mono">{{ v.version }}</span>
                            <span v-if="v.shadow_ours" class="tag ok">有影子包</span>
                            <span v-else-if="v.shadow_exists" class="tag warn">未知来源</span>
                            <span v-else class="tag">原版</span>
                        </li>
                    </ul>
                </section>
            </template>
        </main>
    </div>
</template>

<style scoped>
.app {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
}

.head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 18px 24px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
}

.brand {
    display: flex;
    align-items: center;
    gap: 12px;
}

.logo {
    width: 38px;
    height: 38px;
    border-radius: 10px;
    background: var(--accent);
    color: #fff;
    font-weight: 700;
    font-size: 15px;
    display: grid;
    place-items: center;
    letter-spacing: 0.5px;
}

h1 {
    margin: 0;
    font-size: 16px;
    font-weight: 650;
    letter-spacing: 0.2px;
}

.sub {
    margin: 1px 0 0;
    font-size: 12px;
    color: var(--text-dim);
}

.body {
    flex: 1;
    padding: 20px 24px 28px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 820px;
    width: 100%;
    margin: 0 auto;
}

.card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 18px 20px;
}

.card.center {
    text-align: center;
    padding: 48px 20px;
}

.state-head {
    display: flex;
    align-items: center;
    gap: 9px;
    margin-bottom: 14px;
}

.state-head h2,
.state-head h3 {
    margin: 0;
    font-size: 15px;
    font-weight: 650;
}

.state-head h3 {
    font-size: 13.5px;
}

.dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    flex: none;
    background: var(--text-dim);
}

.dot.ok {
    background: var(--ok);
}

.dot.warn {
    background: var(--warn);
}

.dot.err {
    background: var(--err);
}

.dot.idle {
    background: var(--text-dim);
}

.lead {
    margin: 0 0 8px;
    font-size: 13.5px;
}

.dim {
    color: var(--text-dim);
    margin: 0 0 6px;
    font-size: 13px;
}

.small {
    font-size: 12px;
}

.ok-text {
    color: var(--ok);
}

.warn-text {
    color: var(--warn);
}

.facts {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 9px;
}

.fact {
    display: grid;
    grid-template-columns: 92px 1fr;
    gap: 12px;
    align-items: baseline;
}

.fact dt {
    color: var(--text-dim);
    font-size: 12.5px;
}

.fact dd {
    margin: 0;
    font-size: 13px;
}

.break {
    word-break: break-all;
}

.note {
    margin: 14px 0 0;
    padding: 9px 12px;
    border-radius: 8px;
    font-size: 12.5px;
}

.warn-note {
    background: var(--warn-soft);
    color: var(--warn);
}

.section-title {
    margin: 0 0 12px;
    font-size: 13.5px;
    font-weight: 650;
}

.pathlist {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 7px;
}

.pathlist li {
    display: flex;
    align-items: baseline;
    gap: 9px;
    flex-wrap: wrap;
    color: var(--text-dim);
}

.tag {
    font-size: 11.5px;
    padding: 1px 7px;
    border-radius: 5px;
    border: 1px solid var(--border);
    color: var(--text-dim);
}

.tag.ok {
    background: var(--ok-soft);
    color: var(--ok);
    border-color: transparent;
}

.btn {
    font: inherit;
    font-size: 13px;
    padding: 8px 18px;
    border-radius: 8px;
    border: 1px solid transparent;
    background: var(--accent);
    color: #fff;
    cursor: pointer;
    transition: opacity 0.15s;
}

.btn:hover:not(:disabled) {
    opacity: 0.88;
}

.btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
}

.btn.ghost {
    background: transparent;
    border-color: var(--border);
    color: var(--text);
}

.btn-row {
    display: flex;
    gap: 10px;
    margin-bottom: 10px;
}

.actions {
    display: flex;
    flex-direction: column;
}

.spinner {
    width: 26px;
    height: 26px;
    margin: 0 auto 16px;
    border: 2.5px solid var(--border);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.7s linear infinite;
}

/* 动作结果卡片 */
.card.good {
    border-color: color-mix(in srgb, var(--ok) 35%, var(--border));
}

.card.bad {
    border-color: color-mix(in srgb, var(--err) 35%, var(--border));
}

.three {
    margin: 0;
    display: grid;
    grid-template-columns: 76px 1fr;
    gap: 8px 12px;
    align-items: baseline;
}

.three dt {
    color: var(--text-dim);
    font-size: 12.5px;
}

.three dd {
    margin: 0;
    font-size: 13px;
}

/* 安装 / 还原的步骤清单 */
.steps {
    margin: 14px 0 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.steps li {
    display: grid;
    grid-template-columns: 18px auto 1fr;
    gap: 8px;
    align-items: baseline;
    font-size: 13px;
}

.steps .icon {
    text-align: center;
    font-weight: 700;
    color: var(--text-dim);
}

.steps li.ok .icon {
    color: var(--ok);
}

.steps li.failed .icon {
    color: var(--err);
}

.steps li.skipped .icon {
    color: var(--text-dim);
}

.steps li.pending,
.steps li.running {
    color: var(--text-dim);
}

.steps .sdetail {
    color: var(--text-dim);
    font-size: 12px;
    word-break: break-all;
}

.tag.warn {
    background: var(--warn-soft);
    color: var(--warn);
    border-color: transparent;
}

@keyframes spin {
    to {
        transform: rotate(360deg);
    }
}
</style>
