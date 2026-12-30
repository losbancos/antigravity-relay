"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.DashboardProvider = void 0;
const vscode = __importStar(require("vscode"));
const accountManager_1 = require("./accountManager");
const modelGroupManager_1 = require("./modelGroupManager");
const tokenStatsManager_1 = require("./tokenStatsManager");
const i18n_1 = require("./i18n");
class DashboardProvider {
    static setLogger(fn) {
        DashboardProvider._logger = typeof fn === 'function' ? fn : null;
    }
    static _log(msg) {
        try {
            if (DashboardProvider._logger) {
                DashboardProvider._logger(msg);
            }
        }
        catch (_) { }
    }
    static createOrShow(extensionUri) {
        const column = vscode.window.activeTextEditor
            ? vscode.window.activeTextEditor.viewColumn
            : undefined;
        if (DashboardProvider._currentPanel) {
            DashboardProvider._log('[Dashboard] Revealing existing panel');
            DashboardProvider._currentPanel._panel.reveal(column);
            return;
        }
        DashboardProvider._log('[Dashboard] Creating new panel');
        const panel = vscode.window.createWebviewPanel(DashboardProvider.viewType, 'Antigravity Relay', column || vscode.ViewColumn.One, {
            enableScripts: true,
            retainContextWhenHidden: true,
            localResourceRoots: [extensionUri]
        });
        DashboardProvider._currentPanel = new DashboardProvider(panel, extensionUri);
    }
    static revive(panel, extensionUri) {
        if (DashboardProvider._currentPanel && DashboardProvider._currentPanel._panel !== panel) {
            DashboardProvider._log('[Dashboard] Disposing duplicate restored panel in favor of active panel');
            try {
                panel.dispose();
            }
            catch (_) { }
            try {
                DashboardProvider._currentPanel._panel.reveal();
            }
            catch (_) { }
            return;
        }
        DashboardProvider._log('[Dashboard] Reviving restored panel');
        try {
            panel.webview.options = {
                enableScripts: true,
                localResourceRoots: [extensionUri]
            };
        }
        catch (_) { }
        DashboardProvider._currentPanel = new DashboardProvider(panel, extensionUri);
    }
    static refresh() {
        if (DashboardProvider._currentPanel) {
            DashboardProvider._currentPanel._update();
        }
    }
    /**
     * Push latest account status to Webview in background (seamless update without reloading full HTML)
     */
    static postUpdate() {
        if (DashboardProvider._currentPanel) {
            DashboardProvider._currentPanel._postState();
        }
    }
    static postWarmupStatus(status) {
        if (DashboardProvider._currentPanel) {
            try {
                DashboardProvider._currentPanel._panel.webview.postMessage({
                    command: 'warmupStatus',
                    status
                });
            }
            catch (_) { }
        }
    }
    constructor(panel, extensionUri) {
        this._disposables = [];
        this._panel = panel;
        this._extensionUri = extensionUri;
        this._update();
        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
        this._panel.onDidChangeViewState(e => {
            if (e && e.webviewPanel && e.webviewPanel.visible) {
                this._postState();
            }
        }, null, this._disposables);
        // Watch configuration changes and refresh UI
        vscode.workspace.onDidChangeConfiguration(e => {
            if (e.affectsConfiguration('antigravityRelay.targetClient') ||
                e.affectsConfiguration('antigravityRelay.autoRotateQuota') ||
                e.affectsConfiguration('antigravityRelay.autoRotateThreshold') ||
                e.affectsConfiguration('antigravityRelay.autoRotateGroup') ||
                e.affectsConfiguration('antigravityRelay.autoRotatePollSeconds') ||
                e.affectsConfiguration('antigravityRelay.maxAutoRotatesPerHour')) {
                this._update();
            }
        }, null, this._disposables);
        this._panel.webview.onDidReceiveMessage(async (message) => {
            try {
                switch (message.command) {
                    case 'ping':
                        this._panel.webview.postMessage({ command: 'pong', ts: Date.now() });
                        return;
                    case 'switch':
                        DashboardProvider._log(`[Dashboard] Received switch request: ${message.email || message.accountId}`);
                        try {
                            this._panel.webview.postMessage({ command: 'switchAck', accountId: message.accountId });
                        }
                        catch (_) { }
                        try {
                            await vscode.commands.executeCommand('antigravityRelay.switchAccount', { accountId: message.accountId, email: message.email });
                        }
                        finally {
                            try {
                                await this._update();
                            }
                            catch (updErr) {
                                DashboardProvider._log(`[Dashboard] Post-switch _update warning: ${updErr && updErr.message ? updErr.message : updErr}`);
                            }
                            try {
                                this._panel.webview.postMessage({ command: 'switchDone', accountId: message.accountId });
                            }
                            catch (_) { }
                        }
                        return;
                    case 'refresh':
                        await vscode.commands.executeCommand('antigravityRelay.refreshAccount', message.accountId);
                        this._update();
                        return;
                    case 'refreshAll':
                        await vscode.commands.executeCommand('antigravityRelay.refreshAllAccounts');
                        this._update();
                        return;
                    case 'addAccount':
                        await vscode.commands.executeCommand('antigravityRelay.addAccount');
                        this._update();
                        return;
                    case 'loginWithToken':
                        await vscode.commands.executeCommand('antigravityRelay.loginWithToken', message.token);
                        this._update();
                        return;
                    case 'exportToken':
                        await vscode.commands.executeCommand('antigravityRelay.exportToken', message.accountId);
                        return;
                    case 'batchExportTokens':
                        await vscode.commands.executeCommand('antigravityRelay.batchExportTokens');
                        return;
                    case 'batchImportTokens':
                        await vscode.commands.executeCommand('antigravityRelay.batchImportTokens', message.jsonText);
                        this._update();
                        return;
                    case 'delete':
                        await vscode.commands.executeCommand('antigravityRelay.deleteAccount', { accountId: message.accountId, email: message.email });
                        return;
                    // === Group management commands ===
                    case 'getGroupsConfig': {
                        const index = accountManager_1.AccountManager.loadIndex();
                        const accounts = (index.accounts || []).map(a => accountManager_1.AccountManager.loadAccount(a.id));
                        const sourceId = message.sourceAccountId || '__all__';
                        const prune = message.prune !== false;
                        let discovered = [];
                        if (sourceId === '__all__') {
                            for (const acc of accounts) {
                                if (acc.cached_quota && acc.cached_quota.data) {
                                    const groups = modelGroupManager_1.ModelGroupManager.extractGroupsFromQuota(acc.cached_quota.data);
                                    for (const g of groups) {
                                        if (!discovered.some(d => d.displayName.toLowerCase() === g.displayName.toLowerCase())) {
                                            discovered.push(g);
                                        }
                                    }
                                }
                            }
                        }
                        else {
                            const targetAcc = accounts.find(a => a.id === sourceId || (sourceId === '__current__' && a.id === index.current_account_id));
                            if (targetAcc && targetAcc.cached_quota && targetAcc.cached_quota.data) {
                                discovered = modelGroupManager_1.ModelGroupManager.extractGroupsFromQuota(targetAcc.cached_quota.data);
                            }
                        }
                        if (discovered.length > 0) {
                            modelGroupManager_1.ModelGroupManager.syncDiscoveredGroups(discovered, prune);
                        }
                        const config = modelGroupManager_1.ModelGroupManager.loadGroups();
                        this._panel.webview.postMessage({
                            command: 'groupsConfig',
                            config: config,
                            sourceAccountId: sourceId
                        });
                        return;
                    }
                    case 'resetGroups': {
                        const config = modelGroupManager_1.ModelGroupManager.resetToDefaults([]);
                        this._panel.webview.postMessage({
                            command: 'groupsConfig',
                            config: config
                        });
                        vscode.commands.executeCommand('antigravityRelay.refreshStatusBar');
                        vscode.window.showInformationMessage((0, i18n_1.t)('configSaved'));
                        return;
                    }
                    case 'saveGroups':
                        // Save full group configuration
                        modelGroupManager_1.ModelGroupManager.saveGroups(message.config);
                        vscode.commands.executeCommand('antigravityRelay.refreshStatusBar');
                        vscode.window.showInformationMessage((0, i18n_1.t)('configSaved'));
                        return;
                    case 'getRefreshInterval':
                        // Get current refresh interval configuration
                        const currentConfig = vscode.workspace.getConfiguration('antigravityRelay');
                        const currentInterval = currentConfig.get('autoRefreshInterval', 5);
                        this._panel.webview.postMessage({
                            command: 'refreshIntervalValue',
                            value: currentInterval
                        });
                        return;
                    case 'setRefreshInterval':
                        // Set refresh interval
                        const newInterval = message.value;
                        vscode.workspace.getConfiguration('antigravityRelay').update('autoRefreshInterval', newInterval, vscode.ConfigurationTarget.Global);
                        return;
                    case 'setTargetClient':
                        // Set target client
                        const newTarget = message.value;
                        await vscode.workspace.getConfiguration('antigravityRelay').update('targetClient', newTarget, vscode.ConfigurationTarget.Global);
                        this._update();
                        return;
                    case 'importAccountsFromFolder':
                        await vscode.commands.executeCommand('antigravityRelay.importAccountsFromFolder');
                        this._update();
                        return;
                    case 'startWarmupQueue':
                        vscode.commands.executeCommand('antigravityRelay.warmup5hQueue').catch((err) => {
                            console.error('[Relay] Warmup queue error:', err);
                        });
                        return;
                    case 'stopWarmupQueue':
                        await vscode.commands.executeCommand('antigravityRelay.stopWarmup5hQueue');
                        return;
                    case 'getWarmupStatus': {
                        const wStatus = await this._getWarmupStatusSafe();
                        this._panel.webview.postMessage({
                            command: 'warmupStatus',
                            status: wStatus
                        });
                        return;
                    }
                    case 'saveAutoRotateConfig': {
                        const relayCfg = vscode.workspace.getConfiguration('antigravityRelay');
                        const enabled = Boolean(message.autoRotateQuota);
                        const rawThreshold = Number(message.autoRotateThreshold);
                        const threshold = Math.max(0, Math.min(50, Number.isFinite(rawThreshold) ? Math.round(rawThreshold) : 5));
                        const group = ['auto', 'claude', 'gemini'].includes(message.autoRotateGroup) ? message.autoRotateGroup : 'auto';
                        const rawPoll = Number(message.autoRotatePollSeconds);
                        const pollSeconds = Math.max(15, Math.min(300, Number.isFinite(rawPoll) ? Math.round(rawPoll) : 45));
                        const rawMaxPerHour = Number(message.maxAutoRotatesPerHour);
                        const maxPerHour = Math.max(0, Math.min(30, Number.isFinite(rawMaxPerHour) ? Math.round(rawMaxPerHour) : 6));
                        await relayCfg.update('autoRotateQuota', enabled, vscode.ConfigurationTarget.Global);
                        await relayCfg.update('autoRotateThreshold', threshold, vscode.ConfigurationTarget.Global);
                        await relayCfg.update('autoRotateGroup', group, vscode.ConfigurationTarget.Global);
                        await relayCfg.update('autoRotatePollSeconds', pollSeconds, vscode.ConfigurationTarget.Global);
                        await relayCfg.update('maxAutoRotatesPerHour', maxPerHour, vscode.ConfigurationTarget.Global);
                        vscode.window.showInformationMessage((0, i18n_1.t)('autoRotateUiSaved'));
                        await this._update();
                        return;
                    }
                    case 'updateUiState':
                        // Persist UI state to index file
                        const uiIndex = accountManager_1.AccountManager.loadIndex();
                        uiIndex.ui_state = { ...uiIndex.ui_state, ...message.state };
                        accountManager_1.AccountManager.saveIndex(uiIndex);
                        return;
                    // === Token stats messages ===
                    case 'getTokenStats': {
                        const range = message.timeRange || message.daysLimit || 'today';
                        const selectedDate = message.selectedDate || null;
                        const breakdownScope = message.breakdownScope === 'all' ? 'all' : 'period';
                        await this._sendTokenStats(range, selectedDate, breakdownScope);
                        return;
                    }
                    case 'refreshTokenStats': {
                        const range = message.timeRange || message.daysLimit || 'today';
                        const selectedDate = message.selectedDate || null;
                        const breakdownScope = message.breakdownScope === 'all' ? 'all' : 'period';
                        await this._sendTokenStats(range, selectedDate, breakdownScope);
                        return;
                    }
                }
            }
            catch (err) {
                console.error('[Relay] Webview message handler error:', err);
                vscode.window.showErrorMessage(`[Relay] ${err.message || err}`);
            }
        }, null, this._disposables);
    }
    static refreshTokenStats() {
        if (DashboardProvider._currentPanel) {
            DashboardProvider._currentPanel._sendTokenStats('today');
        }
    }
    async _sendTokenStats(timeRange = 'today', selectedDate = null, breakdownScope = 'period') {
        try {
            const report = await tokenStatsManager_1.TokenStatsManager.getReport(undefined, timeRange, selectedDate, breakdownScope);
            this._panel.webview.postMessage({
                command: 'tokenStatsData',
                data: report
            });
        }
        catch (err) {
            console.error('[Relay] Failed to send token stats:', err);
        }
    }
    async refresh() {
        this._update();
    }
    dispose() {
        DashboardProvider._currentPanel = undefined;
        this._panel.dispose();
        while (this._disposables.length) {
            const x = this._disposables.pop();
            if (x) {
                x.dispose();
            }
        }
    }
    _escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }
    _getDefaultAutoRotateStatus() {
        let enabled = false;
        let threshold = 5;
        let group = 'auto';
        let pollSeconds = 45;
        let maxPerHour = 6;
        try {
            const cfg = vscode.workspace.getConfiguration('antigravityRelay');
            enabled = cfg.get('autoRotateQuota', false);
            threshold = cfg.get('autoRotateThreshold', 5);
            group = cfg.get('autoRotateGroup', 'auto');
            pollSeconds = cfg.get('autoRotatePollSeconds', 45);
            maxPerHour = cfg.get('maxAutoRotatesPerHour', 6);
        }
        catch (_) {
            // Fallback to safe defaults when configuration API is unavailable
        }
        const safeMaxPerHour = Number.isFinite(Number(maxPerHour)) ? Math.max(0, Math.min(30, Number(maxPerHour))) : 6;
        return {
            enabled: Boolean(enabled),
            threshold: Number.isFinite(Number(threshold)) ? Number(threshold) : 5,
            group: ['auto', 'claude', 'gemini'].includes(group) ? group : 'auto',
            pollSeconds: Number.isFinite(Number(pollSeconds)) ? Number(pollSeconds) : 45,
            maxPerHour: safeMaxPerHour,
            hourlyRotationsCount: 0,
            hourlyCap: safeMaxPerHour,
            hourlyCapReached: false,
            pending: false,
            reasonLabel: null,
            fromAccountId: null,
            inProgress: false,
            lastRotatedAt: 0,
            lastFromEmail: null,
            lastToEmail: null
        };
    }
    async _getAutoRotateStatusSafe() {
        const fallback = this._getDefaultAutoRotateStatus();
        try {
            const status = await vscode.commands.executeCommand('antigravityRelay.getAutoRotateStatus');
            if (status && typeof status === 'object') {
                return { ...fallback, ...status };
            }
        }
        catch (_) {
            // Safe fallback if command is not registered yet
        }
        return fallback;
    }
    async _getWarmupStatusSafe() {
        try {
            const status = await vscode.commands.executeCommand('antigravityRelay.getWarmupStatus');
            if (status && typeof status === 'object') {
                return status;
            }
        }
        catch (_) { }
        return { running: false, current: 0, total: 0, currentEmail: '', waitSeconds: 0, activated: 0, skipped: 0, errors: 0, lastMessage: '' };
    }
    async _update() {
        const index = accountManager_1.AccountManager.loadIndex();
        const groupsConfig = modelGroupManager_1.ModelGroupManager.loadGroups();
        const autoRotateStatus = await this._getAutoRotateStatusSafe();
        const warmupStatus = await this._getWarmupStatusSafe();
        // === Phase 1: Immediate render (using in-memory cache and disk snapshot without network requests) ===
        const accountsDataPhase1 = index.accounts.map(acc => {
            const fullAcc = accountManager_1.AccountManager.loadAccount(acc.id);
            let quota = null;
            if (fullAcc.token) {
                // Read in-memory cache first, fallback to persisted disk snapshot
                quota = accountManager_1.AccountManager.getQuota(fullAcc);
            }
            return {
                ...fullAcc,
                quota,
                isCurrent: acc.id === index.current_account_id
            };
        });
        // Render UI immediately (cached/snapshotted accounts show full cards right away)
        this._panel.webview.html = this._getHtmlForWebview(accountsDataPhase1, groupsConfig, index.ui_state || {}, autoRotateStatus, warmupStatus);
        // === Phase 2: Fetch latest quota for current account in background (if not in live cache) ===
        const currentAccPhase1 = accountsDataPhase1.find(acc => acc.isCurrent && acc.token);
        if (currentAccPhase1 && currentAccPhase1.token) {
            const inMemQuota = accountManager_1.AccountManager.getQuotaFromCache(currentAccPhase1.token.access_token);
            if (!inMemQuota) {
                try {
                    const freshQuota = await accountManager_1.AccountManager.fetchQuotaCached(currentAccPhase1.token.access_token);
                    if (freshQuota && !freshQuota.is_error && index.current_account_id) {
                        accountManager_1.AccountManager.saveAccountQuota(index.current_account_id, freshQuota);
                    }
                    await this._postState();
                }
                catch (e) {
                    if (e.response && e.response.status === 401) {
                        vscode.commands.executeCommand('antigravityRelay.refreshStatusBar');
                    }
                }
            }
        }
    }
    /**
     * Collect latest status of all accounts and push to frontend
     */
    async _postState() {
        const index = accountManager_1.AccountManager.loadIndex();
        const autoRotateStatus = await this._getAutoRotateStatusSafe();
        const warmupStatus = await this._getWarmupStatusSafe();
        const accountsData = index.accounts.map(acc => {
            const fullAcc = accountManager_1.AccountManager.loadAccount(acc.id);
            let quota = null;
            if (fullAcc.token) {
                quota = accountManager_1.AccountManager.getQuota(fullAcc);
            }
            return {
                ...fullAcc,
                quota,
                isCurrent: acc.id === index.current_account_id
            };
        });
        this._panel.webview.postMessage({
            command: 'updateAccounts',
            accounts: accountsData,
            autoRotateStatus,
            warmupStatus
        });
    }
    _getHtmlForWebview(accountsData, groupsConfig, uiState = {}, autoRotateStatus = null, warmupStatus = null) {
        const accountsJson = JSON.stringify(accountsData);
        const groupsJson = JSON.stringify(groupsConfig);
        const translationsJson = JSON.stringify((0, i18n_1.getTranslations)());
        const uiStateJson = JSON.stringify(uiState);
        const targetClientConfig = vscode.workspace.getConfiguration('antigravityRelay').get('targetClient') || 'all';
        const arStatus = autoRotateStatus && typeof autoRotateStatus === 'object'
            ? { ...this._getDefaultAutoRotateStatus(), ...autoRotateStatus }
            : this._getDefaultAutoRotateStatus();
        const autoRotateJson = JSON.stringify(arStatus).replace(/</g, '\\u003c');
        const wStatus = warmupStatus && typeof warmupStatus === 'object'
            ? warmupStatus
            : { running: false, current: 0, total: 0, currentEmail: '', waitSeconds: 0, activated: 0, skipped: 0, errors: 0, lastMessage: '' };
        const warmupJson = JSON.stringify(wStatus).replace(/</g, '\\u003c');
        const arHourlyCap = Number.isFinite(Number(arStatus.hourlyCap))
            ? Number(arStatus.hourlyCap)
            : (Number.isFinite(Number(arStatus.maxPerHour)) ? Number(arStatus.maxPerHour) : 6);
        const arHourlyCount = Number.isFinite(Number(arStatus.hourlyRotationsCount)) ? Number(arStatus.hourlyRotationsCount) : 0;
        let arPillClass = 'disabled';
        let arPillText = 'Disabled';
        if (arStatus.inProgress) {
            arPillClass = 'switching';
            arPillText = 'Switching...';
        }
        else if (arStatus.hourlyCapReached) {
            arPillClass = 'waiting';
            arPillText = `⏸️ Hourly limit (${arHourlyCount}/${arHourlyCap}/hr)`;
        }
        else if (arStatus.pending) {
            arPillClass = 'waiting';
            const reason = arStatus.reasonLabel ? this._escapeHtml(arStatus.reasonLabel) : 'active task';
            arPillText = `⏳ Waiting for task (${reason})`;
        }
        else if (arStatus.enabled) {
            arPillClass = 'active';
            arPillText = arHourlyCap > 0 ? `Active · ${arHourlyCount}/${arHourlyCap}/hr` : 'Active';
        }
        const arLastSwitchHtml = arStatus.lastRotatedAt > 0
            ? `Last switch: ${this._escapeHtml(arStatus.lastFromEmail || '?')} → ${this._escapeHtml(arStatus.lastToEmail || '?')} (${new Date(arStatus.lastRotatedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })})`
            : '';
        return `<!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Antigravity Relay</title>
                <style>
                    :root {

                        --primary-blue: #0ea5e9;
                        --primary-blue-hover: #0284c7;
                        --primary-teal: #14b8a6;
                        --primary-teal-hover: #0d9488;
                        --bg-modal: rgba(0, 0, 0, 0.6);
                        --bg-card: var(--vscode-sideBar-background);
                        --bg-input: var(--vscode-input-background);
                        --border-color: var(--vscode-widget-border);
                        --text-primary: var(--vscode-foreground);
                        --text-secondary: var(--vscode-descriptionForeground);
                        --accent-blue: rgba(14, 165, 233, 0.1);
                        --radius: 12px;
                        --transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
                    }
                    body {
                        font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif);
                        padding: 10px 14px;
                        margin: 0;
                        color: var(--text-primary);
                        background-color: var(--vscode-editor-background);
                        line-height: 1.35;
                        overflow-x: hidden;
                    }
                    /* Compact Header */
                    .header {
                        margin-bottom: 10px;
                        display: flex;
                        flex-direction: column;
                        gap: 8px;
                    }
                    .header-top-row {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 10px;
                        padding-bottom: 8px;
                        border-bottom: 1px solid var(--border-color);
                    }
                    .header-title-section {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                    }
                    .header h1 {
                        margin: 0;
                        font-size: 18px;
                        font-weight: 700;
                        letter-spacing: -0.3px;
                        background: linear-gradient(135deg, var(--text-primary) 0%, var(--primary-blue) 100%);
                        -webkit-background-clip: text;
                        -webkit-text-fill-color: transparent;
                        white-space: nowrap;
                    }
                    .header-right-controls {
                        display: flex;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 8px;
                    }
                    .header-toolbar-row {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 8px;
                    }
                    .toolbar-left {
                        display: flex;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 6px;
                    }
                    .toolbar-right {
                        display: flex;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 6px;
                    }
                    .search-input {
                        padding: 4px 10px;
                        font-size: 12px;
                        border-radius: 6px;
                        border: 1px solid var(--border-color);
                        background: var(--vscode-input-background);
                        color: var(--vscode-input-foreground);
                        outline: none;
                        width: 170px;
                    }
                    .search-input:focus {
                        border-color: var(--primary-blue);
                    }
                    .filter-pills {
                        display: inline-flex;
                        background: var(--vscode-sideBar-background);
                        border: 1px solid var(--border-color);
                        border-radius: 6px;
                        padding: 2px;
                        gap: 2px;
                    }
                    .filter-pill {
                        padding: 3px 9px;
                        font-size: 11px;
                        font-weight: 500;
                        border-radius: 4px;
                        cursor: pointer;
                        color: var(--text-secondary);
                        background: transparent;
                        border: none;
                        transition: var(--transition);
                    }
                    .filter-pill:hover {
                        color: var(--text-primary);
                    }
                    .filter-pill.active {
                        background: rgba(14, 165, 233, 0.16);
                        color: var(--primary-blue);
                        font-weight: 600;
                    }
                    .compact-select {
                        padding: 4px 8px;
                        font-size: 11px;
                        border-radius: 6px;
                        border: 1px solid var(--border-color);
                        background: var(--vscode-input-background);
                        color: var(--vscode-input-foreground);
                        outline: none;
                    }

                    /* Collapsible Tools & Settings Drawer */
                    .tools-drawer {
                        display: none;
                        flex-direction: column;
                        gap: 10px;
                        padding: 10px 12px;
                        margin-bottom: 10px;
                        background: var(--bg-card);
                        border: 1px solid var(--border-color);
                        border-radius: 10px;
                    }
                    .tools-drawer.open {
                        display: flex;
                    }
                    .tools-drawer-row {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 8px;
                    }
                    .tools-btn-group {
                        display: flex;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 6px;
                    }

                    /* Unified Summary Bar (Flat, Lightweight, Modern) */
                    .summary-strip {
                        display: grid;
                        grid-template-columns: repeat(4, minmax(0, 1fr));
                        gap: 8px;
                        margin-bottom: 12px;
                    }
                    .summary-chip {
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        gap: 8px;
                        padding: 9px 11px;
                        background: var(--bg-card);
                        border: 1px solid var(--border-color);
                        border-radius: 7px;
                        min-width: 0;
                    }
                    .summary-chip-main {
                        display: flex;
                        flex-direction: column;
                        gap: 2px;
                        min-width: 0;
                    }
                    .summary-chip-label {
                        font-size: 10px;
                        font-weight: 600;
                        text-transform: uppercase;
                        letter-spacing: 0.4px;
                        color: var(--text-secondary);
                    }
                    .summary-chip-value {
                        font-size: 13px;
                        font-weight: 700;
                        color: var(--text-primary);
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                    }
                    .summary-chip-sub {
                        font-size: 10px;
                        color: var(--text-secondary);
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                    }
                    .summary-chip-hint {
                        font-size: 10px;
                        color: #eab308;
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                    }

                    /* Quick Sort Pills & Warmup Controls */
                    .sort-pills {
                        display: inline-flex;
                        align-items: center;
                        gap: 4px;
                        flex-wrap: wrap;
                    }
                    .sort-pill {
                        min-height: 26px;
                        padding: 3px 9px;
                        font-size: 11px;
                        font-weight: 500;
                        border-radius: 6px;
                        border: 1px solid var(--border-color);
                        background: var(--vscode-button-secondaryBackground);
                        color: var(--vscode-button-secondaryForeground);
                        cursor: pointer;
                    }
                    .sort-pill:hover {
                        border-color: var(--primary-blue);
                    }
                    .sort-pill.is-active {
                        background: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                        border-color: transparent;
                    }
                    #btnWarmupQueue.is-running {
                        color: #8a3900;
                        background: rgba(234, 179, 8, 0.16);
                        border: 1px solid rgba(234, 179, 8, 0.5);
                    }
                    body.vscode-dark #btnWarmupQueue.is-running,
                    body.vscode-high-contrast #btnWarmupQueue.is-running {
                        color: #fde68a;
                    }
                    .warmup-status-strip {
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        gap: 8px;
                        margin: 6px 0 10px;
                        padding: 7px 11px;
                        border-radius: 6px;
                        background: rgba(234, 179, 8, 0.10);
                        border: 1px solid rgba(234, 179, 8, 0.35);
                        color: var(--text-primary);
                        font-size: 12px;
                    }
                    .warmup-status-strip[hidden] {
                        display: none;
                    }

                    /* Unified Multi-Account Card Grid (Flat) */
                    #dashboardViewContainer {
                        display: block;
                    }
                    .account-grid {
                        display: grid;
                        grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
                        gap: 10px;
                    }
                    .account-card {
                        display: flex;
                        flex-direction: column;
                        justify-content: space-between;
                        gap: 10px;
                        padding: 12px;
                        border-radius: 8px;
                        background: var(--bg-card);
                        border: 1px solid var(--border-color);
                        transition: border-color 0.15s ease;
                        position: relative;
                        min-width: 0;
                    }
                    .account-card:hover {
                        border-color: var(--primary-blue);
                    }
                    .account-card.current-account {
                        border-color: var(--primary-teal);
                        background: rgba(20, 184, 166, 0.055);
                    }
                    .account-card-head {
                        display: flex;
                        justify-content: space-between;
                        align-items: flex-start;
                        gap: 8px;
                        min-width: 0;
                    }
                    .account-card-ident {
                        display: flex;
                        align-items: flex-start;
                        gap: 8px;
                        min-width: 0;
                        flex: 1;
                    }
                    .account-card-ident .status-dot {
                        margin-top: 5px;
                        flex-shrink: 0;
                    }
                    .account-card-titles {
                        display: flex;
                        flex-direction: column;
                        gap: 2px;
                        min-width: 0;
                        flex: 1;
                    }
                    .account-card-email {
                        font-size: 13px;
                        font-weight: 650;
                        color: var(--text-primary);
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                    }
                    .account-card-name {
                        font-size: 11px;
                        color: var(--text-secondary);
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                    }
                    .account-card-badges {
                        display: flex;
                        align-items: center;
                        gap: 4px;
                        flex-shrink: 0;
                    }
                    .tier-pill {
                        font-size: 10px;
                        font-weight: 700;
                        padding: 2px 7px;
                        border-radius: 6px;
                        background: rgba(14, 165, 233, 0.14);
                        color: #38bdf8;
                        border: 1px solid rgba(56, 189, 248, 0.3);
                        letter-spacing: 0.3px;
                    }
                    .tier-pill.free {
                        background: rgba(127, 127, 127, 0.12);
                        color: var(--text-secondary);
                        border-color: var(--border-color);
                    }
                    .tier-pill.ultra {
                        background: rgba(168, 85, 247, 0.16);
                        color: #c084fc;
                        border-color: rgba(192, 132, 252, 0.35);
                    }
                    .active-pill {
                        font-size: 10px;
                        font-weight: 700;
                        padding: 2px 7px;
                        border-radius: 6px;
                        background: rgba(20, 184, 166, 0.16);
                        color: #2dd4bf;
                        border: 1px solid rgba(20, 184, 166, 0.4);
                    }

                    /* Unified Flat 2-Pool Telemetry Bars */
                    .pool-list {
                        display: flex;
                        flex-direction: column;
                        gap: 9px;
                        padding: 9px 10px;
                        border-radius: 7px;
                        background: var(--vscode-editor-background);
                        border: 1px solid var(--border-color);
                    }
                    .pool-block {
                        display: flex;
                        flex-direction: column;
                        gap: 4px;
                    }
                    .pool-heading {
                        display: inline-flex;
                        align-items: center;
                        gap: 6px;
                        font-size: 11px;
                        font-weight: 650;
                        color: var(--text-primary);
                    }
                    .pool-bars,
                    .table-pool-bars {
                        display: grid;
                        gap: 4px;
                        width: 100%;
                        min-width: 0;
                    }
                    .pool-bar,
                    .table-pool-bar {
                        position: relative;
                        display: flex;
                        align-items: center;
                        height: 22px;
                        overflow: hidden;
                        background: var(--vscode-input-background, var(--vscode-editor-background));
                        border: 1px solid var(--border-color);
                        border-radius: 6px;
                        box-sizing: border-box;
                    }
                    .pool-bar.is-weekly-only,
                    .table-pool-bar.is-weekly-only {
                        height: 24px;
                    }
                    .pool-bar.is-idle-5h,
                    .table-pool-bar.is-idle-5h {
                        border-style: dashed;
                    }
                    .pool-bar-fill,
                    .table-pool-bar-fill {
                        position: absolute;
                        inset: 0 auto 0 0;
                        width: var(--fill-width, 0%);
                        background: var(--fill-color, #4ade80);
                        opacity: 0.24;
                        transition: width 0.3s ease;
                    }
                    .pool-bar-text,
                    .table-pool-bar-text {
                        position: relative;
                        z-index: 1;
                        width: 100%;
                        padding: 0 8px;
                        overflow: hidden;
                        color: var(--vscode-editor-foreground, var(--text-primary));
                        font-size: 11px;
                        font-weight: 600;
                        font-variant-numeric: tabular-nums;
                        line-height: 1;
                        text-overflow: ellipsis;
                        white-space: nowrap;
                    }
                    .bar-pct {
                        font-weight: 700;
                    }
                    .bar-pct.pct-high {
                        color: #4ade80;
                    }
                    .bar-pct.pct-mid {
                        color: #fbbf24;
                    }
                    .bar-pct.pct-low {
                        color: #f87171;
                    }
                    body.vscode-light .bar-pct.pct-high {
                        color: #15803d;
                    }
                    body.vscode-light .bar-pct.pct-mid {
                        color: #b45309;
                    }
                    body.vscode-light .bar-pct.pct-low {
                        color: #dc2626;
                    }
                    .pool-no-data,
                    .table-pool-no-data {
                        padding: 4px 8px;
                        color: var(--text-secondary);
                        background: var(--vscode-input-background, var(--vscode-editor-background));
                        border: 1px solid var(--border-color);
                        border-radius: 6px;
                        font-size: 11px;
                    }
                    .pool-empty-state {
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        gap: 8px;
                        padding: 10px 12px;
                        border-radius: 7px;
                        background: var(--vscode-editor-background);
                        border: 1px dashed var(--border-color);
                        font-size: 11px;
                        color: var(--text-secondary);
                    }
                    .pool-empty-state.error {
                        border-color: rgba(248, 113, 113, 0.45);
                        color: #fca5a5;
                        background: rgba(248, 113, 113, 0.06);
                    }
                    .account-card-foot {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        gap: 8px;
                        padding-top: 2px;
                    }
                    .account-card-time {
                        font-size: 11px;
                        color: var(--text-secondary);
                        white-space: nowrap;
                    }
                    .table-pool-cell {
                        min-width: 175px;
                        max-width: 225px;
                    }
                    .account-table tr.current-account td {
                        background: rgba(20, 184, 166, 0.055);
                    }
                    @media (max-width: 780px) {
                        .summary-strip {
                            grid-template-columns: repeat(2, minmax(0, 1fr));
                        }
                    }

                    @keyframes fadeIn {
                        from { opacity: 0; transform: translateY(10px); }
                        to { opacity: 1; transform: translateY(0); }
                    }

                    /* Buttons */
                    .btn-group {
                        display: flex;
                        gap: 4px;
                        flex-wrap: wrap;
                        align-items: center;
                    }
                    button {
                        padding: 5px 12px;
                        cursor: pointer;
                        border: none;
                        border-radius: 4px;
                        background: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                        font-size: 12px;
                        font-weight: 500;
                        transition: var(--transition);
                        display: flex;
                        align-items: center;
                        gap: 6px;
                        white-space: nowrap;
                    }
                    button:hover {
                        background: var(--vscode-button-hoverBackground);
                        filter: brightness(1.1);
                    }
                    button:active {
                        transform: scale(0.98);
                    }
                    button:disabled {
                        opacity: 0.4;
                        cursor: not-allowed;
                    }
                    button.secondary {
                        background: var(--vscode-button-secondaryBackground);
                        color: var(--vscode-button-secondaryForeground);
                    }
                    button.teal {
                        background: linear-gradient(135deg, #14b8a6 0%, #0d9488 100%);
                        color: white !important;
                    }
                    button.blue {
                        background: linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%);
                        color: white !important;
                    }

                    /* Custom Global Tooltip */
                    #custom-global-tooltip {
                        position: fixed;
                        visibility: hidden;
                        opacity: 0;
                        background: var(--vscode-editor-background);
                        border: 1px solid var(--vscode-widget-border, var(--border-color));
                        padding: 10px;
                        border-radius: 6px;
                        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
                        color: var(--vscode-editor-foreground);
                        font-family: 'Consolas', 'Courier New', monospace;
                        font-size: 12px;
                        white-space: pre;
                        z-index: 99999;
                        pointer-events: none;
                        transition: opacity 0.15s ease;
                        line-height: 1.4;
                    }
                    #custom-global-tooltip.visible {
                        visibility: visible;
                        opacity: 1;
                    }
                    button.danger {
                        background: #fee2e2;
                        color: #dc2626 !important;
                        border: 1px solid #fecaca;
                    }
                    button.danger:hover {
                        background: #fecaca;
                        border-color: #fca5a5;
                    }
                    button.icon-btn {
                        padding: 5px;
                        min-width: 32px;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    }
                    button.icon-btn.danger-hover {
                        border: 1px solid transparent;
                    }
                    button.icon-btn.danger-hover:hover {
                        background: rgba(239, 68, 68, 0.1) !important;
                        color: #ef4444 !important;
                        border-color: rgba(239, 68, 68, 0.3);
                    }
                    button.icon-btn svg {
                        width: 15px;
                        height: 15px;
                        opacity: 0.85;
                        transition: opacity 0.2s, scale 0.2s;
                        transform-origin: center;
                    }
                    button.icon-btn:hover svg {
                        opacity: 1;
                        scale: 1.15;
                    }
                    @keyframes spin {
                        100% { transform: rotate(360deg); }
                    }
                    .rotating {
                        animation: spin 1s linear infinite !important;
                    }

                    /* Responsive Media Queries */
                    @media (max-width: 500px) {
                        .header-top-row {
                            flex-direction: column;
                            align-items: flex-start;
                        }
                        .account-grid {
                            grid-template-columns: 1fr;
                        }
                    }

                    @media (max-width: 350px) {
                        body { padding: 8px; }
                        .header h1 { font-size: 16px; }
                    }

                    /* View Toggle */
                    .view-toggle {
                        display: flex;
                        background: var(--vscode-button-secondaryBackground);
                        border-radius: 8px;
                        padding: 3px;
                        width: fit-content;
                    }
                    .view-toggle-btn {
                        padding: 4px 14px;
                        cursor: pointer;
                        border-radius: 6px;
                        font-size: 12px;
                        font-weight: 500;
                        color: var(--vscode-button-secondaryForeground);
                        transition: var(--transition);
                        user-select: none;
                    }
                    .view-toggle-btn:hover {
                        color: var(--vscode-foreground);
                    }
                    .view-toggle-btn.active {
                        background: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                        box-shadow: 0 2px 8px rgba(0,0,0,0.2);
                    }
                    .list-view {
                        display: none;
                        width: 100%;
                        overflow-x: auto;
                    }
                    .list-view.active {
                        display: block;
                    }
                    .account-table {
                        width: 100%;
                        border-collapse: separate;
                        border-spacing: 0;
                        font-size: 12px;
                        background: var(--vscode-sideBar-background);
                        border-radius: 4px;
                        overflow: hidden;
                        border: 1px solid var(--border-color);
                    }
                    .account-table th {
                        text-align: left;
                        padding: 6px 8px;
                        background: var(--vscode-editor-group-header-tabsBackground);
                        border-bottom: 1px solid var(--border-color);
                        font-weight: 600;
                        color: var(--text-secondary);
                        white-space: nowrap;
                    }
                     .account-table td {
                        padding: 8px 10px;
                        border-bottom: 1px solid var(--border-color);
                        vertical-align: middle;
                        white-space: nowrap;
                    }
                    .account-table .btn-group {
                        flex-wrap: nowrap !important;
                    }
                    th.sortable {
                        cursor: pointer;
                        user-select: none;
                        transition: color 0.2s;
                    }
                    th.sortable:hover {
                        color: var(--text-primary);
                    }
                    .sort-icon {
                        font-size: 10px;
                        margin-left: 4px;
                        display: inline-block;
                        width: 10px;
                    }
                    .status-dot {
                        display: inline-block;
                        width: 8px;
                        height: 8px;
                        border-radius: 50%;
                    }
                    .status-dot.active {
                        background: #4ade80;
                        box-shadow: 0 0 8px rgba(74, 222, 128, 0.6);
                    }
                    .status-dot.inactive {
                        background: var(--text-secondary);
                        opacity: 0.3;
                    }

                    /* Modal Overlays */
                    .modal-overlay {
                        display: none;
                        position: fixed;
                        top: 0; left: 0; width: 100%; height: 100%;
                        background: var(--bg-modal);
                        z-index: 1000;
                        justify-content: center;
                        align-items: center;
                        backdrop-filter: blur(8px);
                    }
                    .modal-overlay.active { display: flex; }
                    .modal {
                        background: var(--vscode-sideBar-background);
                        border: 1px solid var(--border-color);
                        border-radius: 16px;
                        width: 90%;
                        max-width: 640px;
                        max-height: 85vh;
                        overflow: visible; /* Allow dropdowns to overflow if needed */
                        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4);
                        display: flex;
                        flex-direction: column;
                        position: relative;
                    }
                    .modal-header {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        padding: 8px 12px;
                        background: var(--vscode-editor-group-header-tabsBackground);
                        border-bottom: 1px solid var(--border-color);
                        border-top-left-radius: 16px;
                        border-top-right-radius: 16px;
                    }
                    .modal-header h2 {
                        margin: 0;
                        font-size: 16px;
                        font-weight: 600;
                    }
                    .modal-close {
                        background: transparent;
                        color: var(--text-secondary);
                        font-size: 20px;
                        padding: 0 8px;
                        border-radius: 4px;
                        min-width: auto;
                    }
                    .modal-close:hover {
                        background: rgba(255, 255, 255, 0.1);
                        color: var(--text-primary);
                    }
                    .modal-body {
                        padding: 8px 8px 20px 8px;
                        overflow-y: auto;
                        flex: 1;
                        position: relative;
                    }
                    .modal-footer {
                        padding: 10px 12px;
                        background: var(--vscode-editor-group-header-tabsBackground);
                        border-top: 1px solid var(--border-color);
                        display: flex;
                        justify-content: flex-end;
                        gap: 8px;
                        border-bottom-left-radius: 16px;
                        border-bottom-right-radius: 16px;
                    }

                    /* Group Management Styles */
                    .info-tip {
                        background: var(--accent-blue);
                        border: 1px solid var(--primary-blue);
                        border-radius: 8px;
                        padding: 12px 16px;
                        margin-bottom: 20px;
                        font-size: 13px;
                        color: var(--text-primary);
                        display: flex;
                        align-items: flex-start;
                        gap: 10px;
                    }
                    .action-buttons {
                        display: flex;
                        gap: 2px;
                        margin-bottom: 12px;
                    }
                    .groups-section-title {
                        font-size: 14px;
                        font-weight: 700;
                        margin-bottom: 6px;
                        color: var(--text-secondary);
                        text-transform: uppercase;
                        letter-spacing: 0.5px;
                    }
                    .groups-list {
                        display: flex;
                        flex-direction: column;
                        gap: 8px;
                    }
                    .group-source-bar {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                        background: var(--card-bg, rgba(255, 255, 255, 0.04));
                        border: 1px solid var(--border-color);
                        border-radius: 8px;
                        padding: 8px 12px;
                        margin-bottom: 12px;
                    }
                    .group-source-label {
                        font-size: 12px;
                        font-weight: 600;
                        color: var(--text-secondary);
                        white-space: nowrap;
                    }
                    .group-source-select {
                        flex: 1;
                        background: var(--bg-input, rgba(0, 0, 0, 0.2));
                        border: 1px solid var(--border-color);
                        color: var(--text-primary);
                        border-radius: 4px;
                        padding: 4px 8px;
                        font-size: 12px;
                    }
                    .group-source-select:focus {
                        outline: none;
                        border-color: var(--primary-blue);
                    }
                    .group-item-card {
                        background: var(--card-bg, rgba(255, 255, 255, 0.04));
                        border: 1px solid var(--border-color);
                        border-radius: 8px;
                        padding: 10px 14px;
                        display: flex;
                        align-items: center;
                        gap: 12px;
                        transition: var(--transition);
                    }
                    .group-item-card:hover {
                        border-color: var(--primary-teal);
                        background: rgba(20, 184, 166, 0.08);
                    }
                    .group-item-card.disabled-group {
                        opacity: 0.55;
                    }
                    .group-toggle-wrap {
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                    }
                    .group-toggle-checkbox {
                        cursor: pointer;
                        width: 17px;
                        height: 17px;
                        accent-color: var(--primary-teal);
                    }
                    .group-info-main {
                        flex: 1;
                        display: flex;
                        flex-direction: column;
                        gap: 4px;
                        min-width: 0;
                    }
                    .group-name-row {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                    }
                    .group-name-label {
                        font-size: 11px;
                        color: var(--text-secondary);
                        white-space: nowrap;
                    }
                    .group-short-input {
                        background: var(--bg-input, rgba(0, 0, 0, 0.2));
                        border: 1px solid var(--border-color);
                        color: var(--text-primary);
                        border-radius: 4px;
                        padding: 3px 8px;
                        font-size: 13px;
                        font-weight: 600;
                        width: 170px;
                        transition: border-color 0.2s;
                    }
                    .group-short-input:focus {
                        outline: none;
                        border-color: var(--primary-blue);
                    }
                    .group-official-desc {
                        font-size: 12px;
                        color: var(--text-secondary);
                        display: flex;
                        align-items: center;
                        gap: 6px;
                        flex-wrap: wrap;
                    }
                    .group-badge {
                        background: rgba(14, 165, 233, 0.15);
                        color: var(--text-primary);
                        border-radius: 4px;
                        padding: 1px 6px;
                        font-size: 11px;
                        font-family: monospace;
                    }
                    .group-order-controls {
                        display: flex;
                        flex-direction: column;
                        gap: 2px;
                    }
                    .group-order-btn {
                        background: transparent;
                        border: 1px solid var(--border-color);
                        color: var(--text-secondary);
                        border-radius: 4px;
                        cursor: pointer;
                        font-size: 10px;
                        padding: 3px 6px;
                        line-height: 1;
                        transition: var(--transition);
                    }
                    .group-order-btn:hover:not(:disabled) {
                        background: var(--primary-teal);
                        color: #fff;
                        border-color: var(--primary-teal);
                    }
                    .group-order-btn:disabled {
                        opacity: 0.25;
                        cursor: not-allowed;
                    }
                    .empty-state {
                        text-align: center;
                        padding: 60px 24px;
                        color: var(--text-secondary);
                    }
                    .empty-state-icon { font-size: 48px; margin-bottom: 10px; }

                    /* Token View Styles */
                    .token-view {
                        display: flex;
                        flex-direction: column;
                        gap: 12px;
                        animation: fadeIn 0.3s ease;
                    }
                    .token-toolbar {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        padding: 8px 12px;
                        background: var(--vscode-sideBar-background);
                        border: 1px solid var(--border-color);
                        border-radius: 8px;
                    }
                    .token-toolbar-left {
                        display: flex;
                        align-items: center;
                        gap: 12px;
                    }
                    .token-view-title {
                        font-size: 15px;
                        font-weight: 700;
                        color: var(--text-primary);
                    }
                    .token-scan-time {
                        font-size: 11px;
                        color: var(--text-secondary);
                    }
                    .token-toolbar-right {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                    }
                    .token-range-toggle {
                        display: flex;
                        background: var(--vscode-editor-background);
                        border: 1px solid var(--border-color);
                        border-radius: 6px;
                        overflow: hidden;
                    }
                    .token-range-btn {
                        padding: 3px 10px;
                        font-size: 11px;
                        background: transparent;
                        border: none;
                        color: var(--text-secondary);
                        cursor: pointer;
                        transition: var(--transition);
                    }
                    .token-range-btn:hover {
                        color: var(--text-primary);
                    }
                    .token-range-btn.active {
                        background: var(--primary-blue);
                        color: #fff;
                        font-weight: 600;
                    }
                    .token-kpi-grid {
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
                        gap: 8px;
                    }
                    .token-kpi-card {
                        background: var(--vscode-sideBar-background);
                        border: 1px solid var(--border-color);
                        border-radius: 8px;
                        padding: 10px;
                        display: flex;
                        flex-direction: column;
                        gap: 6px;
                        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
                    }
                    .token-kpi-card.highlight {
                        border-color: rgba(74, 222, 128, 0.4);
                        background: linear-gradient(135deg, var(--vscode-sideBar-background) 0%, rgba(74, 222, 128, 0.05) 100%);
                    }
                    .token-kpi-header {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                    }
                    .token-kpi-title {
                        font-size: 12px;
                        font-weight: 600;
                        color: var(--text-secondary);
                    }
                    .token-badge {
                        font-size: 10px;
                        padding: 1px 6px;
                        border-radius: 4px;
                        background: rgba(14, 165, 233, 0.15);
                        color: var(--primary-blue);
                        font-weight: 500;
                    }
                    .token-badge.today {
                        background: rgba(14, 165, 233, 0.15);
                        color: #0ea5e9;
                    }
                    .token-badge.yesterday {
                        background: rgba(168, 85, 247, 0.15);
                        color: #a855f7;
                    }
                    .token-badge.week {
                        background: rgba(59, 130, 246, 0.15);
                        color: #3b82f6;
                    }
                    .token-badge.range7d {
                        background: rgba(245, 158, 11, 0.15);
                        color: #f59e0b;
                    }
                    .token-badge.range30d {
                        background: rgba(20, 184, 166, 0.15);
                        color: #14b8a6;
                    }
                    .token-badge.all {
                        background: rgba(100, 116, 139, 0.15);
                        color: #94a3b8;
                    }
                    .token-badge.hit-rate {
                        background: rgba(16, 185, 129, 0.15);
                        color: #10b981;
                    }
                    .token-kpi-value {
                        font-size: 24px;
                        font-weight: 700;
                        color: var(--text-primary);
                        letter-spacing: -0.5px;
                        line-height: 1.1;
                    }
                    .token-kpi-value.green {
                        color: #10b981;
                    }
                    .token-kpi-details {
                        display: flex;
                        flex-direction: column;
                        gap: 2px;
                        font-size: 11px;
                        color: var(--text-secondary);
                        margin-top: 4px;
                        border-top: 1px dashed rgba(127, 127, 127, 0.15);
                        padding-top: 4px;
                    }
                    .token-kpi-subitem {
                        display: flex;
                        justify-content: space-between;
                    }
                    .token-kpi-subitem.cache b {
                        color: #10b981;
                    }
                    .token-kpi-subitem.green b {
                        color: #10b981;
                    }
                    .token-section-card {
                        background: var(--vscode-sideBar-background);
                        border: 1px solid var(--border-color);
                        border-radius: 8px;
                        padding: 8px 12px;
                        display: flex;
                        flex-direction: column;
                        gap: 4px;
                    }
                    .token-section-header {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                    }
                    .token-section-title {
                        font-size: 13px;
                        font-weight: 600;
                        color: var(--text-primary);
                    }
                    .token-legend {
                        display: flex;
                        gap: 12px;
                        font-size: 11px;
                        color: var(--text-secondary);
                    }
                    .legend-item {
                        display: flex;
                        align-items: center;
                        gap: 4px;
                    }
                    .legend-dot {
                        width: 8px;
                        height: 8px;
                        border-radius: 2px;
                    }
                    .legend-dot.billed { background: #0ea5e9; }
                    .legend-dot.cache { background: #10b981; }

                    .token-chart-container {
                        height: 72px;
                        display: flex;
                        align-items: flex-end;
                        gap: 6px;
                        padding: 2px 6px;
                        box-sizing: border-box;
                        position: relative;
                        overflow-x: auto;
                        overflow-y: hidden;
                    }
                    .token-chart-container::-webkit-scrollbar {
                        height: 4px;
                    }
                    .token-chart-container::-webkit-scrollbar-thumb {
                        background: rgba(127, 127, 127, 0.25);
                        border-radius: 4px;
                    }
                    .token-bar-col {
                        flex: 1;
                        min-width: 16px;
                        height: 100%;
                        display: flex;
                        flex-direction: column;
                        justify-content: flex-end;
                        align-items: center;
                        position: relative;
                        cursor: pointer;
                    }
                    .token-bar-stack {
                        width: 100%;
                        max-width: 24px;
                        display: flex;
                        flex-direction: column;
                        justify-content: flex-end;
                        border-radius: 3px 3px 0 0;
                        overflow: hidden;
                        transition: var(--transition);
                    }
                    .token-bar-col:hover .token-bar-stack {
                        filter: brightness(1.25);
                    }
                    .token-bar-col.selected .token-bar-stack {
                        outline: 1.5px solid #f59e0b;
                        box-shadow: 0 0 6px rgba(245, 158, 11, 0.45);
                        filter: brightness(1.15);
                    }
                    .token-bar-col.selected .token-bar-date {
                        color: #f59e0b;
                        font-weight: 700;
                    }
                    .token-trend-hint {
                        font-size: 11px;
                        color: var(--text-secondary);
                        margin-left: 8px;
                        font-weight: 400;
                    }
                    .token-drilldown-reset {
                        font-size: 11px;
                        padding: 2px 8px;
                        border-radius: 999px;
                        background: rgba(245, 158, 11, 0.14);
                        color: #f59e0b;
                        border: 1px solid rgba(245, 158, 11, 0.35);
                        cursor: pointer;
                        font-weight: 500;
                        transition: var(--transition);
                    }
                    .token-drilldown-reset:hover {
                        background: rgba(245, 158, 11, 0.25);
                    }
                    .token-expand-btn {
                        font-size: 11px;
                        padding: 3px 10px;
                        border-radius: 4px;
                        background: transparent;
                        color: var(--primary-blue);
                        border: 1px solid var(--border-color);
                        cursor: pointer;
                        transition: var(--transition);
                    }
                    .token-expand-btn:hover {
                        background: rgba(14, 165, 233, 0.08);
                        border-color: var(--primary-blue);
                    }
                    .token-scope-toggle {
                        display: inline-flex;
                        background: var(--vscode-editor-background);
                        border: 1px solid var(--border-color);
                        border-radius: 5px;
                        overflow: hidden;
                        flex-shrink: 0;
                    }
                    .token-scope-btn {
                        padding: 2px 8px;
                        font-size: 10px;
                        background: transparent;
                        border: none;
                        color: var(--text-secondary);
                        cursor: pointer;
                        transition: var(--transition);
                    }
                    .token-scope-btn:hover {
                        color: var(--text-primary);
                    }
                    .token-scope-btn.active {
                        background: var(--primary-blue);
                        color: #fff;
                        font-weight: 600;
                    }
                    .bar-cache {
                        background: #10b981;
                        width: 100%;
                    }
                    .bar-billed {
                        background: #0ea5e9;
                        width: 100%;
                    }
                    .token-bar-date {
                        font-size: 9px;
                        line-height: 12px;
                        height: 12px;
                        margin-top: 2px;
                        color: var(--text-secondary);
                        white-space: nowrap;
                        text-align: center;
                        width: 100%;
                    }

                    .token-grid-cols {
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
                        gap: 10px;
                    }
                    .token-table-scroll {
                        max-height: 280px;
                        overflow-y: auto;
                    }
                    .token-data-table {
                        width: 100%;
                        border-collapse: collapse;
                        font-size: 12px;
                    }
                    .token-data-table th {
                        text-align: left;
                        padding: 6px 8px;
                        color: var(--text-secondary);
                        font-weight: 500;
                        border-bottom: 1px solid var(--border-color);
                        position: sticky;
                        top: 0;
                        background: var(--vscode-sideBar-background);
                        z-index: 1;
                    }
                    .token-data-table td {
                        padding: 6px 8px;
                        border-bottom: 1px solid rgba(127, 127, 127, 0.08);
                        color: var(--text-primary);
                    }
                    .token-data-table tr:hover td {
                        background: rgba(14, 165, 233, 0.05);
                    }
                    .token-proj-bar {
                        height: 4px;
                        border-radius: 2px;
                        background: var(--primary-blue);
                        margin-top: 3px;
                    }
                    .token-model-icon-box {
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                        width: 14px;
                        height: 14px;
                        flex-shrink: 0;
                    }
                    .token-model-icon-box svg {
                        width: 14px;
                        height: 14px;
                        display: block;
                    }

                    /* Auto-Rotate Relay Compact Panel */
                    .auto-rotate-card {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 10px;
                        padding: 8px 12px;
                        margin-bottom: 12px;
                        background: var(--bg-card);
                        border: 1px solid var(--border-color);
                        border-radius: 8px;
                    }
                    .auto-rotate-status-wrap {
                        display: flex;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 8px;
                    }
                    .auto-rotate-title {
                        font-size: 12px;
                        font-weight: 700;
                        color: var(--text-primary);
                        display: inline-flex;
                        align-items: center;
                        gap: 4px;
                    }
                    .relay-pill {
                        display: inline-flex;
                        align-items: center;
                        gap: 4px;
                        padding: 2px 8px;
                        border-radius: 999px;
                        font-size: 11px;
                        font-weight: 600;
                        border: 1px solid transparent;
                    }
                    .relay-pill.active {
                        background: rgba(20, 184, 166, 0.14);
                        color: var(--primary-teal);
                        border-color: rgba(20, 184, 166, 0.4);
                    }
                    .relay-pill.disabled {
                        background: rgba(127, 127, 127, 0.12);
                        color: var(--text-secondary);
                        border-color: var(--border-color);
                    }
                    .relay-pill.waiting {
                        background: rgba(251, 191, 36, 0.14);
                        color: #fbbf24;
                        border-color: rgba(251, 191, 36, 0.4);
                    }
                    .relay-pill.switching {
                        background: rgba(14, 165, 233, 0.16);
                        color: var(--primary-blue);
                        border-color: rgba(14, 165, 233, 0.45);
                    }
                    .auto-rotate-last {
                        font-size: 11px;
                        color: var(--text-secondary);
                    }
                    .auto-rotate-controls {
                        display: flex;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 10px;
                    }
                    .relay-control {
                        display: inline-flex;
                        align-items: center;
                        gap: 4px;
                        font-size: 11px;
                        color: var(--text-secondary);
                    }
                    .relay-num-input {
                        width: 48px;
                        padding: 3px 6px;
                        font-size: 12px;
                        border-radius: 6px;
                        border: 1px solid var(--border-color);
                        background: var(--vscode-input-background);
                        color: var(--vscode-input-foreground);
                        outline: none;
                    }
                    .relay-select {
                        padding: 3px 6px;
                        font-size: 12px;
                        border-radius: 6px;
                        border: 1px solid var(--border-color);
                        background: var(--vscode-input-background);
                        color: var(--vscode-input-foreground);
                        outline: none;
                    }
                </style>
            </head>
            <body>
                <div class="header">
                    <div class="header-top-row">
                        <div class="header-title-section">
                            <h1>Antigravity Relay</h1>
                            <span class="tier-pill" id="headerAccountCountBadge">${accountsData.length} accounts</span>
                            <span class="relay-pill ${arPillClass}" id="autoRotateStatusPill" style="cursor:pointer;" onclick="toggleToolsDrawer()" title="Auto-Rotate status (click to open Tools & Settings)">⚡ ${arPillText}</span>
                        </div>
                        <div class="header-right-controls">
                            <div class="view-toggle">
                                <div class="view-toggle-btn active" id="btnViewDashboard" onclick="switchView('dashboard')">Dashboard</div>
                                <div class="view-toggle-btn" id="btnViewList" onclick="switchView('list')">Table</div>
                                <div class="view-toggle-btn" id="btnViewToken" onclick="switchView('token')">📊 ${(0, i18n_1.t)('tokenStatsTab')}</div>
                            </div>
                        </div>
                    </div>

                    <div class="header-toolbar-row" id="accountsToolbarRow">
                        <div class="toolbar-left">
                            <input type="text" id="accountSearchInput" class="search-input" placeholder="🔍 Search email / name..." oninput="onFilterChange()" />
                            <div class="filter-pills">
                                <button type="button" class="filter-pill active" id="filterAllBtn" onclick="setAccountFilter('all')">All</button>
                                <button type="button" class="filter-pill" id="filterReadyBtn" onclick="setAccountFilter('ready')">Available</button>
                                <button type="button" class="filter-pill" id="filterLowBtn" onclick="setAccountFilter('low')">Low / 0%</button>
                            </div>
                            <select id="gridSortSelect" class="compact-select" onchange="onGridSortChange(this.value)">
                                <option value="wk_reset">Sort: WK Reset Soonest</option>
                                <option value="gemini_5h">Sort: Quota 5H ↓</option>
                                <option value="gemini_wk">Sort: Quota WK ↓</option>
                                <option value="claude">Sort: Claude WK ↓</option>
                                <option value="lastActive">Sort: Last Active</option>
                                <option value="email">Sort: Email A-Z</option>
                            </select>
                            <div class="sort-pills" aria-label="Quick quota sort">
                                <button type="button" class="sort-pill" data-sort-key="wk_reset" onclick="setAccountSort('wk_reset')">WK Reset</button>
                                <button type="button" class="sort-pill" data-sort-key="gemini_5h" onclick="setAccountSort('gemini_5h')">5H</button>
                                <button type="button" class="sort-pill" data-sort-key="gemini_wk" onclick="setAccountSort('gemini_wk')">WK</button>
                                <button type="button" class="sort-pill" data-sort-key="claude" onclick="setAccountSort('claude')">Claude</button>
                            </div>
                        </div>
                        <div class="toolbar-right">
                            <button class="blue" onclick="addAccount()">+ ${(0, i18n_1.t)('addAccount')}</button>
                            <button class="secondary" onclick="refreshAll()">↻ ${(0, i18n_1.t)('refreshAll')}</button>
                            <button class="secondary" id="btnWarmupQueue" onclick="toggleWarmupQueue()" title="Tự lọc tài khoản chưa chạy 5H và gửi 1 ping giãn cách an toàn để bật đếm 5H">🔥 Warmup 5H</button>
                            <button class="secondary" id="btnToggleTools" onclick="toggleToolsDrawer()">⚙ Tools & Settings</button>
                        </div>
                    </div>
                </div>

                <!-- Collapsible Tools & Settings Drawer -->
                <div class="tools-drawer" id="toolsDrawer">
                    <div class="tools-drawer-row">
                        <div class="tools-btn-group">
                            <button class="teal" onclick="openGroupManager()">${(0, i18n_1.t)('groupingTab')}</button>
                            <button class="secondary" onclick="openTokenLoginModal()">🔑 ${(0, i18n_1.t)('tokenLoginBtn')}</button>
                            <button class="secondary" onclick="batchExport()">📦 ${(0, i18n_1.t)('batchExportBtn')}</button>
                            <button class="secondary" onclick="openBatchImportModal()">📥 ${(0, i18n_1.t)('batchImportBtn')}</button>
                            <button class="secondary" onclick="importAccountsFromFolder()">📂 Import Folder...</button>
                        </div>
                        <div class="tools-btn-group">
                            <label style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text-secondary);">
                                ${(0, i18n_1.t)('targetClientsLabel')}:
                                <select id="targetClientSelect" onchange="updateTargetClient()" class="compact-select">
                                    <option value="all">${(0, i18n_1.t)('targetClientAll')}</option>
                                    <option value="ide">${(0, i18n_1.t)('targetClientIde')}</option>
                                    <option value="app_cli">${(0, i18n_1.t)('targetClientAppCli')}</option>
                                </select>
                            </label>
                            <label style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text-secondary);">
                                ${(0, i18n_1.t)('refreshIntervalLabel')}:
                                <select id="refreshIntervalSelect" onchange="updateRefreshInterval()" class="compact-select">
                                    <option value="1">1 ${(0, i18n_1.t)('minutes')}</option>
                                    <option value="2">2 ${(0, i18n_1.t)('minutes')}</option>
                                    <option value="5">5 ${(0, i18n_1.t)('minutes')}</option>
                                    <option value="10">10 ${(0, i18n_1.t)('minutes')}</option>
                                    <option value="15">15 ${(0, i18n_1.t)('minutes')}</option>
                                    <option value="30">30 ${(0, i18n_1.t)('minutes')}</option>
                                    <option value="60">60 ${(0, i18n_1.t)('minutes')}</option>
                                </select>
                            </label>
                        </div>
                    </div>

                    <!-- Auto-Rotate Relay Card (inside Settings drawer) -->
                    <div class="auto-rotate-card" id="autoRotateCard" style="margin-bottom:0;">
                        <div class="auto-rotate-status-wrap">
                            <span class="auto-rotate-title">⚡ Auto-Rotate Relay</span>
                            <span class="auto-rotate-last" id="autoRotateLastSwitch">${arLastSwitchHtml}</span>
                        </div>
                        <div class="auto-rotate-controls">
                            <label class="relay-control">
                                <input type="checkbox" id="autoRotateQuotaInput" ${arStatus.enabled ? 'checked' : ''} onchange="saveAutoRotateConfig()">
                                <span>Active</span>
                            </label>
                            <label class="relay-control">
                                <span>Threshold</span>
                                <input type="number" id="autoRotateThresholdInput" class="relay-num-input" min="0" max="50" value="${arStatus.threshold}">
                                <span>%</span>
                            </label>
                            <label class="relay-control">
                                <span>Group</span>
                                <select id="autoRotateGroupSelect" class="relay-select">
                                    <option value="auto"${arStatus.group === 'auto' ? ' selected' : ''}>auto</option>
                                    <option value="claude"${arStatus.group === 'claude' ? ' selected' : ''}>claude</option>
                                    <option value="gemini"${arStatus.group === 'gemini' ? ' selected' : ''}>gemini</option>
                                </select>
                            </label>
                            <label class="relay-control">
                                <span>Poll</span>
                                <input type="number" id="autoRotatePollSecondsInput" class="relay-num-input" min="15" max="300" value="${arStatus.pollSeconds}">
                                <span>s</span>
                            </label>
                            <label class="relay-control">
                                <span>Max/hr (0=∞)</span>
                                <input type="number" id="maxAutoRotatesPerHourInput" class="relay-num-input" min="0" max="30" value="${arHourlyCap}">
                            </label>
                            <button class="blue" style="padding: 4px 10px; font-size: 11px;" onclick="saveAutoRotateConfig()">Save</button>
                        </div>
                    </div>
                </div>

                <!-- Warmup Progress Strip -->
                <div id="warmupStatusStrip" class="warmup-status-strip" role="status" aria-live="polite" hidden></div>

                <!-- Summary Strip (shared across Dashboard & Table views) -->
                <div class="summary-strip" id="summaryStrip"></div>

                <!-- Global Tooltip Element -->
                <div id="custom-global-tooltip"></div>

                <!-- Unified Multi-Account Dashboard Grid -->
                <div id="dashboardViewContainer">
                    <div class="account-grid" id="accountGridContainer"></div>
                </div>

                <!-- Table View Container -->
                <div id="listViewContainer" class="list-view">
                    <table class="account-table">
                        <thead>
                            <tr>
                                <th id="listCounterHeader" style="width: 32px; white-space: nowrap;">#</th>
                                <th class="sortable" onclick="setListSort('email')">Account <span class="sort-icon" id="sort-icon-email"></span></th>
                                <th class="sortable" onclick="setListSort('tier')">${(0, i18n_1.t)('accountTierHeader')} <span class="sort-icon" id="sort-icon-tier"></span></th>
                                <th class="sortable" onclick="setListSort('gemini')">Gemini <span class="sort-icon" id="sort-icon-gemini"></span></th>
                                <th class="sortable" onclick="setListSort('claude')">Claude <span class="sort-icon" id="sort-icon-claude"></span></th>
                                <th class="sortable" onclick="setListSort('lastActive')">${(0, i18n_1.t)('lastActiveHeader')} <span class="sort-icon" id="sort-icon-lastActive"></span></th>
                                <th style="text-align: right; width: 130px;">${(0, i18n_1.t)('actionsHeader')}</th>
                            </tr>
                        </thead>
                        <tbody id="accountTableBody">
                            <!-- Dynamically generated -->
                        </tbody>
                    </table>
                </div>

                <!-- Token Stats View Container -->
                <div id="tokenViewContainer" class="token-view" style="display: none;">
                    <div class="token-toolbar">
                        <div class="token-toolbar-left">
                            <span class="token-view-title">📊 ${(0, i18n_1.t)('tokenStatsTab')}</span>
                            <span id="tokenLastScanTime" class="token-scan-time"></span>
                        </div>
                        <div class="token-toolbar-right">
                            <div class="token-range-toggle">
                                <button class="token-range-btn active" id="btnRangeToday" onclick="setTokenRange('today')">${(0, i18n_1.t)('tokenStatsRangeToday')}</button>
                                <button class="token-range-btn" id="btnRangeYesterday" onclick="setTokenRange('yesterday')">${(0, i18n_1.t)('tokenStatsRangeYesterday')}</button>
                                <button class="token-range-btn" id="btnRange7d" onclick="setTokenRange('7d')">${(0, i18n_1.t)('tokenStatsRange7d')}</button>
                                <button class="token-range-btn" id="btnRange30d" onclick="setTokenRange('30d')">${(0, i18n_1.t)('tokenStatsRange30d')}</button>
                            </div>
                            <button class="secondary" id="btnRefreshTokens" onclick="refreshTokenStatsUI()">🔄 ${(0, i18n_1.t)('tokenStatsRefreshBtn')}</button>
                        </div>
                    </div>

                    <!-- KPI Metrics Card Grid -->
                    <div class="token-kpi-grid">
                        <div class="token-kpi-card">
                            <div class="token-kpi-header">
                                <span class="token-kpi-title">${(0, i18n_1.t)('tokenStatsToday')}</span>
                                <span class="token-badge today">⚡ Today</span>
                            </div>
                            <div class="token-kpi-value" id="kpiTodayGross">-</div>
                            <div class="token-kpi-details">
                                <div class="token-kpi-subitem"><span>${(0, i18n_1.t)('tokenStatsPromptTokens')}:</span><b id="kpiTodayPrompt">-</b></div>
                                <div class="token-kpi-subitem"><span>${(0, i18n_1.t)('tokenStatsOutputTokens')}:</span><b id="kpiTodayCompletion">-</b></div>
                                <div class="token-kpi-subitem cache"><span>${(0, i18n_1.t)('tokenStatsCacheTokens')}:</span><b id="kpiTodayCache">-</b></div>
                                <div class="token-kpi-subitem"><span>${(0, i18n_1.t)('tokenStatsTotalBilled')}:</span><b id="kpiTodayBilled">-</b></div>
                                <div class="token-kpi-subitem"><span>${(0, i18n_1.t)('tokenStatsStepCount')}:</span><b id="kpiTodaySteps">-</b></div>
                                <div class="token-kpi-subitem green" style="border-top: 1px dashed rgba(127,127,127,0.2); padding-top: 4px; margin-top: 4px;">
                                    <span>${(0, i18n_1.t)('tokenStatsCacheHitRate')}:</span><b id="kpiTodayHitRate">-%</b>
                                </div>
                            </div>
                        </div>

                        <div class="token-kpi-card" id="kpiDynamicCard">
                            <div class="token-kpi-header">
                                <span class="token-kpi-title" id="kpiDynamicTitle">${(0, i18n_1.t)('tokenStatsThisWeek')}</span>
                                <span class="token-badge week" id="kpiDynamicBadge">📅 Week</span>
                            </div>
                            <div class="token-kpi-value" id="kpiWeekGross">-</div>
                            <div class="token-kpi-details">
                                <div class="token-kpi-subitem"><span>${(0, i18n_1.t)('tokenStatsPromptTokens')}:</span><b id="kpiWeekPrompt">-</b></div>
                                <div class="token-kpi-subitem"><span>${(0, i18n_1.t)('tokenStatsOutputTokens')}:</span><b id="kpiWeekCompletion">-</b></div>
                                <div class="token-kpi-subitem cache"><span>${(0, i18n_1.t)('tokenStatsCacheTokens')}:</span><b id="kpiWeekCache">-</b></div>
                                <div class="token-kpi-subitem"><span>${(0, i18n_1.t)('tokenStatsTotalBilled')}:</span><b id="kpiWeekBilled">-</b></div>
                                <div class="token-kpi-subitem"><span>${(0, i18n_1.t)('tokenStatsStepCount')}:</span><b id="kpiWeekSteps">-</b></div>
                                <div class="token-kpi-subitem green" style="border-top: 1px dashed rgba(127,127,127,0.2); padding-top: 4px; margin-top: 4px;">
                                    <span>${(0, i18n_1.t)('tokenStatsCacheHitRate')}:</span><b id="kpiWeekHitRate">-%</b>
                                </div>
                            </div>
                        </div>

                        <div class="token-kpi-card">
                            <div class="token-kpi-header">
                                <span class="token-kpi-title">${(0, i18n_1.t)('tokenStatsAllTime')}</span>
                                <span class="token-badge all">🌐 All Time</span>
                            </div>
                            <div class="token-kpi-value" id="kpiAllTimeGross">-</div>
                            <div class="token-kpi-details">
                                <div class="token-kpi-subitem"><span>${(0, i18n_1.t)('tokenStatsPromptTokens')}:</span><b id="kpiAllPrompt">-</b></div>
                                <div class="token-kpi-subitem"><span>${(0, i18n_1.t)('tokenStatsOutputTokens')}:</span><b id="kpiAllCompletion">-</b></div>
                                <div class="token-kpi-subitem cache"><span>${(0, i18n_1.t)('tokenStatsCacheTokens')}:</span><b id="kpiAllCache">-</b></div>
                                <div class="token-kpi-subitem"><span>${(0, i18n_1.t)('tokenStatsTotalBilled')}:</span><b id="kpiAllTimeBilled">-</b></div>
                                <div class="token-kpi-subitem"><span>${(0, i18n_1.t)('tokenStatsConversations')} / ${(0, i18n_1.t)('tokenStatsStepCount')}:</span><b id="kpiAllConvsSteps">-</b></div>
                                <div class="token-kpi-subitem green" style="border-top: 1px dashed rgba(127,127,127,0.2); padding-top: 4px; margin-top: 4px;">
                                    <span>${(0, i18n_1.t)('tokenStatsCacheHitRate')}:</span><b id="kpiAllHitRate">-%</b>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- Usage Trend Bar Chart (supports 24h and daily breakdown) -->
                    <div class="token-section-card">
                        <div class="token-section-header">
                            <div>
                                <span class="token-section-title" id="tokenTrendTitle">📈 ${(0, i18n_1.t)('tokenStatsHourlyTrends')} (${(0, i18n_1.t)('tokenStatsRangeToday')})</span>
                                <span class="token-trend-hint" id="tokenTrendHint"></span>
                            </div>
                            <div class="token-legend">
                                <span class="legend-item"><span class="legend-dot billed"></span>${(0, i18n_1.t)('tokenStatsTotalBilled')}</span>
                                <span class="legend-item"><span class="legend-dot cache"></span>${(0, i18n_1.t)('tokenStatsCacheTokens')}</span>
                            </div>
                        </div>
                        <div class="token-chart-container" id="tokenChartContainer">
                            <div style="margin: auto; color: var(--text-secondary);">${(0, i18n_1.t)('tokenStatsLoading')}</div>
                        </div>
                    </div>

                    <!-- Model Usage Breakdown Card (linked with time range) -->
                    <div class="token-section-card">
                        <div class="token-section-header">
                            <span class="token-section-title" id="tokenModelRankingTitle">🤖 ${(0, i18n_1.t)('tokenStatsModelRanking')} (${(0, i18n_1.t)('tokenStatsRangeToday')})</span>
                            <div id="tokenModelHeaderActions"></div>
                        </div>
                        <div class="token-table-scroll">
                            <table class="token-data-table">
                                <thead>
                                    <tr>
                                        <th style="width: 30px;">#</th>
                                        <th>${(0, i18n_1.t)('tokenStatsModelHeader')}</th>
                                        <th style="text-align: right;">${(0, i18n_1.t)('tokenStatsTokensHeader')}</th>
                                        <th style="text-align: right; width: 110px;">${(0, i18n_1.t)('tokenStatsCacheHitRate')}</th>
                                        <th style="text-align: right; width: 70px;">${(0, i18n_1.t)('tokenStatsStepCount')}</th>
                                    </tr>
                                </thead>
                                <tbody id="tokenModelTableBody">
                                    <tr><td colspan="5" style="text-align: center; color: var(--text-secondary);">${(0, i18n_1.t)('tokenStatsLoading')}</td></tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <!-- Two-column layout: Project Distribution & Active Sessions Ranking -->
                    <div class="token-grid-cols">
                        <div class="token-section-card">
                            <div class="token-section-header">
                                <span class="token-section-title" id="tokenProjectRankingTitle">📁 ${(0, i18n_1.t)('tokenStatsProjectRanking')} (${(0, i18n_1.t)('tokenStatsRangeToday')})</span>
                                <div class="token-scope-toggle">
                                    <button class="token-scope-btn active" id="btnProjScopePeriod" onclick="setBreakdownScope('period')">${(0, i18n_1.t)('tokenStatsScopePeriod')}</button>
                                    <button class="token-scope-btn" id="btnProjScopeAll" onclick="setBreakdownScope('all')">${(0, i18n_1.t)('tokenStatsScopeAll')}</button>
                                </div>
                            </div>
                            <div class="token-table-scroll">
                                <table class="token-data-table">
                                    <thead>
                                        <tr>
                                            <th style="width: 30px;">#</th>
                                            <th>${(0, i18n_1.t)('tokenStatsProjectHeader')}</th>
                                            <th style="text-align: right;">${(0, i18n_1.t)('tokenStatsTokensHeader')}</th>
                                            <th style="text-align: right; width: 60px;">${(0, i18n_1.t)('tokenStatsConversations')}</th>
                                        </tr>
                                    </thead>
                                    <tbody id="tokenProjectTableBody">
                                        <tr><td colspan="4" style="text-align: center; color: var(--text-secondary);">${(0, i18n_1.t)('tokenStatsLoading')}</td></tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div class="token-section-card">
                            <div class="token-section-header">
                                <span class="token-section-title" id="tokenTopSessionsTitle">🔥 ${(0, i18n_1.t)('tokenStatsActiveSessions')} (${(0, i18n_1.t)('tokenStatsRangeToday')})</span>
                                <div style="display:flex;align-items:center;gap:6px;">
                                    <div id="tokenSessionHeaderActions"></div>
                                    <div class="token-scope-toggle">
                                        <button class="token-scope-btn active" id="btnSessScopePeriod" onclick="setBreakdownScope('period')">${(0, i18n_1.t)('tokenStatsScopePeriod')}</button>
                                        <button class="token-scope-btn" id="btnSessScopeAll" onclick="setBreakdownScope('all')">${(0, i18n_1.t)('tokenStatsScopeAll')}</button>
                                    </div>
                                </div>
                            </div>
                            <div class="token-table-scroll">
                                <table class="token-data-table">
                                    <thead>
                                        <tr>
                                            <th style="width: 30px;">#</th>
                                            <th>${(0, i18n_1.t)('tokenStatsSessionHeader')}</th>
                                            <th style="text-align: right;">${(0, i18n_1.t)('tokenStatsTokensHeader')}</th>
                                            <th style="text-align: right; width: 75px;">${(0, i18n_1.t)('tokenStatsTimeHeader')}</th>
                                        </tr>
                                    </thead>
                                    <tbody id="tokenSessionsTableBody">
                                        <tr><td colspan="4" style="text-align: center; color: var(--text-secondary);">${(0, i18n_1.t)('tokenStatsLoading')}</td></tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Group Management Modal -->
                <div class="modal-overlay" id="groupModal">
                    <div class="modal" style="max-width: 620px;">
                        <div class="modal-header">
                            <h2>⚙️ ${(0, i18n_1.t)('statusBarGroupSettingsTitle')}</h2>
                            <button class="modal-close" onclick="closeGroupManager()">&times;</button>
                        </div>
                        <div class="modal-body">
                            <div class="group-source-bar">
                                <span class="group-source-label">📌 ${(0, i18n_1.t)('groupSourceLabel')}:</span>
                                <select id="groupSourceSelect" onchange="changeGroupSource(this.value)" class="group-source-select">
                                    <option value="__all__">${(0, i18n_1.t)('groupSourceAll')}</option>
                                </select>
                                <button class="secondary" style="padding: 4px 10px; font-size: 12px;" onclick="syncFromSelectedSource()" title="${(0, i18n_1.t)('groupSourceExtractTip')}">🔄 ${(0, i18n_1.t)('groupSourceExtractBtn')}</button>
                            </div>
                            <div class="info-tip" style="margin-bottom: 12px;">
                                <span>💡</span>
                                <span>${(0, i18n_1.t)('statusBarGroupSettingsTip')}</span>
                            </div>
                            <div class="groups-list" id="groupsList">
                                <!-- Group list rendered dynamically -->
                            </div>
                        </div>
                        <div class="modal-footer">
                            <button class="secondary" onclick="resetGroupsToDefault()">${(0, i18n_1.t)('resetDefaultsBtn')}</button>
                            <div style="flex: 1;"></div>
                            <button class="secondary" onclick="closeGroupManager()">${(0, i18n_1.t)('cancel')}</button>
                            <button class="blue" onclick="saveGroups()">${(0, i18n_1.t)('saveGroupsBtn')}</button>
                        </div>
                    </div>
                </div>

                <!-- Token Login Modal -->
                <div class="modal-overlay" id="tokenLoginModal">
                    <div class="modal" style="max-width: 480px;">
                        <div class="modal-header">
                            <h2>🔑 ${(0, i18n_1.t)('tokenLoginTitle')}</h2>
                            <button class="modal-close" onclick="closeTokenLoginModal()">&times;</button>
                        </div>
                        <div class="modal-body">
                            <div class="info-tip">
                                <span>💡</span>
                                <span>${(0, i18n_1.t)('tokenLoginDescription')}</span>
                            </div>
                            <textarea id="tokenInput" placeholder="${(0, i18n_1.t)('tokenLoginPlaceholder')}" style="width:100%;min-height:80px;padding:10px;border-radius:8px;border:1px solid var(--border-color);background:var(--bg-input);color:var(--text-primary);font-family:monospace;font-size:13px;resize:vertical;box-sizing:border-box;"></textarea>
                            <div style="margin-top:10px;font-size:12px;color:var(--text-secondary);">${(0, i18n_1.t)('tokenSecurityWarning')}</div>
                        </div>
                        <div class="modal-footer">
                            <button class="secondary" onclick="closeTokenLoginModal()">${(0, i18n_1.t)('cancel')}</button>
                            <button class="blue" onclick="submitTokenLogin()">${(0, i18n_1.t)('tokenLoginSubmit')}</button>
                        </div>
                    </div>
                </div>

                <!-- Batch Import Modal -->
                <div class="modal-overlay" id="batchImportModal">
                    <div class="modal" style="max-width: 520px;">
                        <div class="modal-header">
                            <h2>📥 ${(0, i18n_1.t)('batchImportTitle')}</h2>
                            <button class="modal-close" onclick="closeBatchImportModal()">&times;</button>
                        </div>
                        <div class="modal-body">
                            <div class="info-tip">
                                <span>💡</span>
                                <span>${(0, i18n_1.t)('batchImportDescription')}</span>
                            </div>
                            <textarea id="batchImportInput" placeholder="${(0, i18n_1.t)('batchImportPlaceholder')}" style="width:100%;min-height:120px;padding:10px;border-radius:8px;border:1px solid var(--border-color);background:var(--bg-input);color:var(--text-primary);font-family:monospace;font-size:12px;resize:vertical;box-sizing:border-box;"></textarea>
                            <div style="margin-top:10px;font-size:12px;color:var(--text-secondary);">${(0, i18n_1.t)('tokenSecurityWarning')}</div>
                        </div>
                        <div class="modal-footer">
                            <button class="secondary" onclick="closeBatchImportModal()">${(0, i18n_1.t)('cancel')}</button>
                            <button class="blue" onclick="submitBatchImport()">${(0, i18n_1.t)('batchImportSubmit')}</button>
                        </div>
                    </div>
                </div>

                <script>
                    const vscode = acquireVsCodeApi();
                    const state = vscode.getState() || {};
                    const translations = ${translationsJson};
                    let initialUiState = ${uiStateJson};
                    const rawSavedView = state.currentView || initialUiState.currentView || 'dashboard';
                    let currentView = (rawSavedView === 'list' || rawSavedView === 'token') ? rawSavedView : 'dashboard';
                    let accounts = ${accountsJson};
                    let groupsConfig = ${groupsJson};
                    let initialTargetClient = "${targetClientConfig}";
                    let autoRotateStatus = ${autoRotateJson};
                    let warmupStatus = ${warmupJson};
                    let accountFilter = state.accountFilter || 'all';
                    let accountSearch = '';
                    let toolsDrawerOpen = false;

                    const SORT_SCHEMA_VERSION = 2;
                    const SORT_KEYS = ['wk_reset', 'gemini_5h', 'gemini_wk', 'claude', 'lastActive', 'email', 'tier'];
                    const DEFAULT_SORT_DIRECTIONS = {
                        wk_reset: 'asc',
                        gemini_5h: 'desc',
                        gemini_wk: 'desc',
                        claude: 'desc',
                        lastActive: 'desc',
                        email: 'asc',
                        tier: 'asc'
                    };

                    function normalizeSortKey(val) {
                        if (!val || val === 'default' || val === 'gemini') return 'wk_reset';
                        return SORT_KEYS.indexOf(val) >= 0 ? val : 'wk_reset';
                    }

                    function normalizeSortOrder(val, key) {
                        if (val === 'asc' || val === 'desc') return val;
                        return DEFAULT_SORT_DIRECTIONS[key] || 'asc';
                    }

                    const rawSavedSortKey = state.sortSchemaVersion === SORT_SCHEMA_VERSION
                        ? (state.accountSortKey || state.gridSortKey || state.listSortKey)
                        : null;
                    let accountSortKey = normalizeSortKey(rawSavedSortKey || (initialUiState.sortSchemaVersion === SORT_SCHEMA_VERSION ? initialUiState.listSortKey : 'wk_reset'));
                    let accountSortOrder = normalizeSortOrder(
                        state.sortSchemaVersion === SORT_SCHEMA_VERSION
                            ? (state.accountSortOrder || state.listSortOrder)
                            : (initialUiState.sortSchemaVersion === SORT_SCHEMA_VERSION ? initialUiState.listSortOrder : null),
                        accountSortKey
                    );
                    let gridSortKey = accountSortKey;
                    let listSortKey = accountSortKey;
                    let listSortOrder = accountSortOrder;

                    function msg(key, ...args) {
                        let text = translations[key] || key;
                        args.forEach((arg, i) => {
                            text = text.replace('{' + i + '}', String(arg));
                        });
                        return text;
                    }

                    function saveSortState(persistToHost) {
                        gridSortKey = accountSortKey;
                        listSortKey = accountSortKey;
                        listSortOrder = accountSortOrder;
                        vscode.setState({
                            ...vscode.getState(),
                            sortSchemaVersion: SORT_SCHEMA_VERSION,
                            accountSortKey,
                            accountSortOrder,
                            gridSortKey,
                            listSortKey,
                            listSortOrder,
                            currentView
                        });
                        if (persistToHost) {
                            vscode.postMessage({
                                command: 'updateUiState',
                                state: {
                                    currentView,
                                    sortSchemaVersion: SORT_SCHEMA_VERSION,
                                    listSortKey,
                                    listSortOrder
                                }
                            });
                        }
                    }

                    function toggleToolsDrawer() {
                        toolsDrawerOpen = !toolsDrawerOpen;
                        const drawer = document.getElementById('toolsDrawer');
                        const btn = document.getElementById('btnToggleTools');
                        if (drawer) drawer.classList.toggle('open', toolsDrawerOpen);
                        if (btn) btn.classList.toggle('blue', toolsDrawerOpen);
                    }

                    function setAccountFilter(filter) {
                        accountFilter = filter || 'all';
                        ['all', 'ready', 'low'].forEach(f => {
                            const el = document.getElementById('filter' + f.charAt(0).toUpperCase() + f.slice(1) + 'Btn');
                            if (el) el.classList.toggle('active', f === accountFilter);
                        });
                        vscode.setState({ ...vscode.getState(), accountFilter });
                        render();
                        if (currentView === 'list') renderListView();
                    }

                    function onFilterChange() {
                        const input = document.getElementById('accountSearchInput');
                        accountSearch = input ? input.value.trim().toLowerCase() : '';
                        render();
                        if (currentView === 'list') renderListView();
                    }

                    function setAccountSort(key, order) {
                        accountSortKey = normalizeSortKey(key);
                        accountSortOrder = normalizeSortOrder(order, accountSortKey);
                        saveSortState(true);
                        render();
                        if (currentView === 'list') renderListView();
                    }

                    function onGridSortChange(val) {
                        setAccountSort(val);
                    }

                    function setListSort(headerKey) {
                        let key = headerKey;
                        if (headerKey === 'gemini') {
                            key = accountSortKey === 'gemini_wk' ? 'gemini_wk' : 'gemini_5h';
                        } else {
                            key = normalizeSortKey(headerKey);
                        }
                        const nextOrder = accountSortKey === key
                            ? (accountSortOrder === 'asc' ? 'desc' : 'asc')
                            : (DEFAULT_SORT_DIRECTIONS[key] || 'asc');
                        setAccountSort(key, nextOrder);
                    }

                    function renderWarmupStatus(status) {
                        if (status && typeof status === 'object') {
                            warmupStatus = status;
                        }
                        const st = warmupStatus || {};
                        const running = Boolean(st.running);
                        const hCount = Number(st.hourlyCount || 0);
                        const hLim = Number(st.hourlyLimit || 4);
                        const dCount = Number(st.dailyCount || 0);
                        const dLim = Number(st.dailyLimit || 10);
                        const cdSec = Number(st.cooldownRemainingSec || 0);
                        const guardTag = hCount + '/' + hLim + 'h · ' + dCount + '/' + dLim + 'd';
                        const btn = document.getElementById('btnWarmupQueue');
                        const strip = document.getElementById('warmupStatusStrip');
                        if (btn) {
                            btn.classList.toggle('is-running', running);
                            if (running) {
                                const cur = Number(st.current || 0);
                                const tot = Number(st.total || 0);
                                const wait = Number(st.waitSeconds || 0);
                                btn.textContent = '⏹ Stop Warmup (' + cur + '/' + tot + (wait > 0 ? ' · ' + wait + 's' : '') + ')';
                                btn.title = 'Dừng hàng đợi Warmup 5H · An toàn: ' + guardTag;
                            } else if (cdSec > 0) {
                                const cdMin = Math.ceil(cdSec / 60);
                                btn.textContent = '🛡 Warmup Pause (' + cdMin + 'm)';
                                btn.title = 'Bộ đếm chống gắn cờ đang tạm nghỉ ' + cdMin + ' phút · ' + guardTag;
                            } else {
                                btn.textContent = '🔥 Warmup 5H (' + guardTag + ')';
                                btn.title = 'Tự lọc acc chưa có 5H và kích hoạt giãn cách 25-42s · Giới hạn an toàn: ' + guardTag;
                            }
                        }
                        if (strip) {
                            const hasMsg = Boolean(st.lastMessage);
                            strip.hidden = !(running || hasMsg || cdSec > 0);
                            if (running) {
                                const cur = Number(st.current || 0);
                                const tot = Number(st.total || 0);
                                const wait = Number(st.waitSeconds || 0);
                                const emailTxt = st.currentEmail ? (' · ' + st.currentEmail) : '';
                                const waitTxt = wait > 0 ? (' · đợi giãn cách ' + wait + 's') : ' · đang xử lý...';
                                strip.innerHTML = '<span>🔥 <b>Warmup:</b> ' + cur + '/' + tot + escapeHtml(emailTxt) + escapeHtml(waitTxt) + '</span>' +
                                    '<span style="color:var(--text-secondary);">Bật: ' + Number(st.activated || 0) + ' · Đã có 5H: ' + Number(st.skippedActive5h || 0) + ' · 🛡 ' + escapeHtml(guardTag) + '</span>';
                            } else if (hasMsg || cdSec > 0) {
                                const infoText = st.lastMessage || ('Bộ đếm an toàn đang tạm khóa ' + Math.ceil(cdSec / 60) + ' phút.');
                                strip.innerHTML = '<span>🛡 <b>Warmup 5H:</b> ' + escapeHtml(infoText) + '</span>' +
                                    '<span style="color:var(--text-secondary);">An toàn: ' + escapeHtml(guardTag) + '</span>';
                            }
                        }
                    }

                    function toggleWarmupQueue() {
                        vscode.postMessage({
                            command: (warmupStatus && warmupStatus.running) ? 'stopWarmupQueue' : 'startWarmupQueue'
                        });
                    }

                    // Update refresh interval
                    function updateRefreshInterval() {
                        const select = document.getElementById('refreshIntervalSelect');
                        const value = parseInt(select.value, 10);
                        vscode.postMessage({ command: 'setRefreshInterval', value: value });
                    }

                    // Update target client
                    function updateTargetClient() {
                        const select = document.getElementById('targetClientSelect');
                        const value = select.value;
                        vscode.postMessage({ command: 'setTargetClient', value: value });
                    }

                    function importAccountsFromFolder() {
                        vscode.postMessage({ command: 'importAccountsFromFolder' });
                    }

                    function saveAutoRotateConfig() {
                        const quotaEl = document.getElementById('autoRotateQuotaInput');
                        const thresholdEl = document.getElementById('autoRotateThresholdInput');
                        const groupEl = document.getElementById('autoRotateGroupSelect');
                        const pollEl = document.getElementById('autoRotatePollSecondsInput');
                        const maxHrEl = document.getElementById('maxAutoRotatesPerHourInput');
                        const rawThreshold = thresholdEl ? Number(thresholdEl.value) : 5;
                        const threshold = Math.max(0, Math.min(50, Number.isFinite(rawThreshold) ? Math.round(rawThreshold) : 5));
                        const rawPoll = pollEl ? Number(pollEl.value) : 45;
                        const pollSeconds = Math.max(15, Math.min(300, Number.isFinite(rawPoll) ? Math.round(rawPoll) : 45));
                        const rawMaxHr = maxHrEl && maxHrEl.value !== '' ? Number(maxHrEl.value) : 6;
                        const maxPerHour = Math.max(0, Math.min(30, Number.isFinite(rawMaxHr) ? Math.round(rawMaxHr) : 6));
                        const group = groupEl ? groupEl.value : 'auto';
                        const enabled = quotaEl ? Boolean(quotaEl.checked) : false;
                        if (thresholdEl) thresholdEl.value = String(threshold);
                        if (pollEl) pollEl.value = String(pollSeconds);
                        if (maxHrEl) maxHrEl.value = String(maxPerHour);
                        vscode.postMessage({
                            command: 'saveAutoRotateConfig',
                            autoRotateQuota: enabled,
                            autoRotateThreshold: threshold,
                            autoRotateGroup: group,
                            autoRotatePollSeconds: pollSeconds,
                            maxAutoRotatesPerHour: maxPerHour
                        });
                    }

                    function renderAutoRotateStatus(status) {
                        if (!status || typeof status !== 'object') return;
                        autoRotateStatus = status;
                        const hourlyCap = Number.isFinite(Number(status.hourlyCap))
                            ? Number(status.hourlyCap)
                            : (Number.isFinite(Number(status.maxPerHour)) ? Number(status.maxPerHour) : 6);
                        const hourlyCount = Number.isFinite(Number(status.hourlyRotationsCount)) ? Number(status.hourlyRotationsCount) : 0;
                        const pill = document.getElementById('autoRotateStatusPill');
                        if (pill) {
                            let cls = 'disabled';
                            let txt = '⚡ Off';
                            if (status.inProgress) {
                                cls = 'switching';
                                txt = '⚡ Switching...';
                            } else if (status.hourlyCapReached) {
                                cls = 'waiting';
                                txt = '⏸️ Limit (' + hourlyCount + '/' + hourlyCap + '/hr)';
                            } else if (status.pending) {
                                cls = 'waiting';
                                txt = '⏳ Waiting (' + (status.reasonLabel || 'task') + ')';
                            } else if (status.enabled) {
                                cls = 'active';
                                txt = hourlyCap > 0 ? ('⚡ Auto · ' + hourlyCount + '/' + hourlyCap + '/hr') : '⚡ Auto';
                            }
                            pill.className = 'relay-pill ' + cls;
                            pill.textContent = txt;
                        }
                        const lastEl = document.getElementById('autoRotateLastSwitch');
                        if (lastEl) {
                            if (status.lastRotatedAt && status.lastRotatedAt > 0) {
                                const timeStr = new Date(status.lastRotatedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
                                lastEl.textContent = 'Last switch: ' + (status.lastFromEmail || '?') + ' → ' + (status.lastToEmail || '?') + ' (' + timeStr + ')';
                            } else {
                                lastEl.textContent = '';
                            }
                        }
                        const quotaEl = document.getElementById('autoRotateQuotaInput');
                        if (quotaEl) quotaEl.checked = Boolean(status.enabled);
                        const thresholdEl = document.getElementById('autoRotateThresholdInput');
                        if (thresholdEl && status.threshold !== undefined) thresholdEl.value = String(status.threshold);
                        const groupEl = document.getElementById('autoRotateGroupSelect');
                        if (groupEl && status.group) groupEl.value = status.group;
                        const pollEl = document.getElementById('autoRotatePollSecondsInput');
                        if (pollEl && status.pollSeconds !== undefined) pollEl.value = String(status.pollSeconds);
                        const maxHrEl = document.getElementById('maxAutoRotatesPerHourInput');
                        if (maxHrEl) maxHrEl.value = String(hourlyCap);
                    }

                    // Listen for messages from extension
                    window.addEventListener('message', event => {
                        const message = event.data;
                        if (message.command === 'groupsConfig') {
                            groupsConfig = message.config;
                            renderGroupsList();
                        } else if (message.command === 'refreshIntervalValue') {
                            const select = document.getElementById('refreshIntervalSelect');
                            if (select) {
                                select.value = message.value.toString();
                            }
                        } else if (message.command === 'updateAccounts') {
                            // Phase 2: Background quota data received, update UI seamlessly
                            accounts = message.accounts;
                            if (message.autoRotateStatus) {
                                renderAutoRotateStatus(message.autoRotateStatus);
                            }
                            if (message.warmupStatus) {
                                renderWarmupStatus(message.warmupStatus);
                            }
                            render();
                            renderListView();
                        } else if (message.command === 'warmupStatus') {
                            renderWarmupStatus(message.status || message.warmupStatus || message);
                        } else if (message.command === 'tokenStatsData') {
                            renderTokenStats(message.data);
                        } else if (message.command === 'switchAck') {
                            onSwitchAck(message.accountId);
                        } else if (message.command === 'switchDone') {
                            resetSwitchButtons();
                        }
                    });

                    // Request refresh interval on init
                    vscode.postMessage({ command: 'getRefreshInterval' });

                    const targetClientSelect = document.getElementById('targetClientSelect');
                    if (targetClientSelect) {
                        targetClientSelect.value = initialTargetClient;
                    }
                    renderAutoRotateStatus(autoRotateStatus);
                    renderWarmupStatus(warmupStatus);

                    function switchView(view) {
                        currentView = (view === 'list' || view === 'token') ? view : 'dashboard';
                        vscode.setState({ ...vscode.getState(), currentView: currentView, listSortKey, listSortOrder });
                        vscode.postMessage({ command: 'updateUiState', state: { currentView: currentView, listSortKey, listSortOrder } });
                        updateViewUI();
                    }

                    function formatCompactModelName(baseId) {
                        if (!baseId) return '';
                        if (/\\s/.test(baseId) && /[A-Z]/.test(baseId)) return baseId;
                        const rawTokens = String(baseId).split('-').filter(Boolean);
                        const merged = [];
                        for (let i = 0; i < rawTokens.length; i++) {
                            const cur = rawTokens[i];
                            const prev = merged[merged.length - 1];
                            if (prev && /^\\d+$/.test(prev) && /^\\d+$/.test(cur)) {
                                merged[merged.length - 1] = prev + '.' + cur;
                            } else {
                                merged.push(cur);
                            }
                        }
                        const acronymMap = { gpt: 'GPT', oss: 'OSS', '3p': '3P' };
                        return merged.map(tok => {
                            const low = tok.toLowerCase();
                            if (acronymMap[low]) return acronymMap[low];
                            if (/^\\d+(?:\\.\\d+)*[a-z]?$/i.test(tok)) return tok.toUpperCase() === tok ? tok : tok.toLowerCase();
                            return tok.charAt(0).toUpperCase() + tok.slice(1);
                        }).join(' ');
                    }

                    function compactModelsForDisplay(models) {
                        if (!Array.isArray(models) || models.length === 0) return [];
                        const suffixRe = /(?:-(?:tiered-(?:high|xhigh)|tiered|sonar|xhigh|high|medium|low))+$/i;
                        const groupsMap = new Map();

                        models.forEach(m => {
                            if (!m) return;
                            const rawId = String(m.model_id || m.name || '').trim();
                            if (!rawId) return;
                            const stripped = rawId.replace(suffixRe, '');
                            const baseId = stripped || rawId;
                            const key = baseId.toLowerCase();
                            const hadSuffix = stripped.toLowerCase() !== rawId.toLowerCase();

                            if (!groupsMap.has(key)) {
                                groupsMap.set(key, {
                                    baseId,
                                    hadSuffix,
                                    count: 1,
                                    item: { ...m }
                                });
                                return;
                            }

                            const entry = groupsMap.get(key);
                            entry.count += 1;
                            entry.hadSuffix = entry.hadSuffix || hadSuffix;
                            const cur = entry.item;

                            const mPct = Number.isFinite(Number(m.percentage)) ? Number(m.percentage) : 100;
                            const curPct = Number.isFinite(Number(cur.percentage)) ? Number(cur.percentage) : 100;
                            if (mPct < curPct) {
                                cur.percentage = m.percentage;
                                if (m.reset_time) cur.reset_time = m.reset_time;
                                if (m.reset_time_raw) cur.reset_time_raw = m.reset_time_raw;
                            } else {
                                if (!cur.reset_time && m.reset_time) cur.reset_time = m.reset_time;
                                if (!cur.reset_time_raw && m.reset_time_raw) cur.reset_time_raw = m.reset_time_raw;
                            }

                            const mWk = m.weekly_percentage !== undefined ? Number(m.weekly_percentage) : mPct;
                            const curWk = cur.weekly_percentage !== undefined ? Number(cur.weekly_percentage) : curPct;
                            if (mWk < curWk) {
                                cur.weekly_percentage = m.weekly_percentage !== undefined ? m.weekly_percentage : m.percentage;
                                if (m.weekly_reset_time) cur.weekly_reset_time = m.weekly_reset_time;
                                if (m.weekly_reset_time_raw) cur.weekly_reset_time_raw = m.weekly_reset_time_raw;
                            } else {
                                if (cur.weekly_percentage === undefined && m.weekly_percentage !== undefined) {
                                    cur.weekly_percentage = m.weekly_percentage;
                                }
                                if (!cur.weekly_reset_time && m.weekly_reset_time) cur.weekly_reset_time = m.weekly_reset_time;
                                if (!cur.weekly_reset_time_raw && m.weekly_reset_time_raw) cur.weekly_reset_time_raw = m.weekly_reset_time_raw;
                            }

                            cur.has_5h = Boolean(cur.has_5h || m.has_5h);
                            cur.has_weekly = Boolean(cur.has_weekly || m.has_weekly);
                        });

                        let compacted = Array.from(groupsMap.values()).map(entry => {
                            const out = { ...entry.item };
                            const rawName = String(out.name || '').trim();
                            const isCleanDisplayName = /\\s/.test(rawName) && !suffixRe.test(rawName);
                            if (isCleanDisplayName) {
                                out.name = rawName;
                            } else if (entry.count > 1 || entry.hadSuffix) {
                                out.name = formatCompactModelName(entry.baseId);
                                if (!out.model_id) out.model_id = entry.baseId;
                            }
                            return out;
                        });

                        const hasGemini4 = compacted.some(m => {
                            const id = String(m.model_id || m.name || '').toLowerCase();
                            return id.includes('gemini-4') || id.includes('gemini 4');
                        });
                        const hasClaude = compacted.some(m => {
                            const id = String(m.model_id || m.name || '').toLowerCase();
                            return id.includes('claude');
                        });

                        if (hasGemini4 && hasClaude) {
                            const gemini4Buckets = new Set(
                                compacted
                                    .filter(m => {
                                        const id = String(m.model_id || m.name || '').toLowerCase();
                                        return id.includes('gemini-4') || id.includes('gemini 4');
                                    })
                                    .map(m => String(m.percentage) + '|' + String(m.weekly_percentage !== undefined ? m.weekly_percentage : m.percentage) + '|' + String(m.reset_time_raw || m.reset_time || ''))
                            );
                            compacted = compacted.filter(m => {
                                const id = String(m.model_id || m.name || '').toLowerCase();
                                const isLegacyGemini = /^(?:gemini[- ]2\\.5|gemini[- ]3\\.5[- ]flash[- ]lite|gemini[- ]3\\.1[- ]flash[- ]lite|gemini[- ]3[- ]flash|gemini[- ]3\\.8[- ]flash)/i.test(id);
                                if (!isLegacyGemini) return true;
                                const bucket = String(m.percentage) + '|' + String(m.weekly_percentage !== undefined ? m.weekly_percentage : m.percentage) + '|' + String(m.reset_time_raw || m.reset_time || '');
                                return !gemini4Buckets.has(bucket);
                            });
                        }

                        return compacted;
                    }

                    let tokenStatsData = null;
                    let tokenStatsLoaded = false;
                    let currentTokenRange = 'today';
                    let selectedTrendDate = null;
                    let currentBreakdownScope = 'period';
                    let showAllTopSessions = false;

                    function escapeHtml(str) {
                        return String(str == null ? '' : str)
                            .replace(/&/g, '&amp;')
                            .replace(/</g, '&lt;')
                            .replace(/>/g, '&gt;')
                            .replace(/"/g, '&quot;');
                    }

                    function syncBreakdownScopeUI() {
                        const isAll = currentBreakdownScope === 'all';
                        const ids = [
                            ['btnProjScopePeriod', !isAll],
                            ['btnProjScopeAll', isAll],
                            ['btnSessScopePeriod', !isAll],
                            ['btnSessScopeAll', isAll]
                        ];
                        ids.forEach(([id, active]) => {
                            const el = document.getElementById(id);
                            if (el) el.classList.toggle('active', active);
                        });
                    }

                    function fetchTokenStats() {
                        vscode.postMessage({
                            command: 'getTokenStats',
                            timeRange: currentTokenRange,
                            selectedDate: selectedTrendDate,
                            breakdownScope: currentBreakdownScope
                        });
                    }

                    function refreshTokenStatsUI() {
                        const btn = document.getElementById('btnRefreshTokens');
                        if (btn) btn.style.opacity = '0.5';
                        vscode.postMessage({
                            command: 'refreshTokenStats',
                            timeRange: currentTokenRange,
                            selectedDate: selectedTrendDate,
                            breakdownScope: currentBreakdownScope
                        });
                    }

                    function setTokenRange(range) {
                        currentTokenRange = range;
                        selectedTrendDate = null;
                        currentBreakdownScope = 'period';
                        showAllTopSessions = false;
                        syncBreakdownScopeUI();
                        const btnToday = document.getElementById('btnRangeToday');
                        const btnYesterday = document.getElementById('btnRangeYesterday');
                        const btn7d = document.getElementById('btnRange7d');
                        const btn30d = document.getElementById('btnRange30d');
                        [btnToday, btnYesterday, btn7d, btn30d].forEach(btn => {
                            if (btn) btn.classList.remove('active');
                        });
                        if (range === 'today' && btnToday) btnToday.classList.add('active');
                        if (range === 'yesterday' && btnYesterday) btnYesterday.classList.add('active');
                        if (range === '7d' && btn7d) btn7d.classList.add('active');
                        if (range === '30d' && btn30d) btn30d.classList.add('active');

                        // If cached report data exists, immediately update second KPI card for instant interaction
                        if (tokenStatsData && tokenStatsData.summary) {
                            updateDynamicKpiCard(tokenStatsData, range);
                        }

                        fetchTokenStats();
                    }

                    function setBreakdownScope(scope) {
                        const targetScope = scope === 'all' ? 'all' : 'period';
                        if (currentBreakdownScope === targetScope) return;
                        currentBreakdownScope = targetScope;
                        if (targetScope === 'all') {
                            selectedTrendDate = null;
                        }
                        showAllTopSessions = false;
                        syncBreakdownScopeUI();
                        fetchTokenStats();
                    }

                    function selectTrendDate(dateStr) {
                        if (!dateStr) return;
                        currentBreakdownScope = 'period';
                        syncBreakdownScopeUI();
                        selectedTrendDate = (selectedTrendDate === dateStr) ? null : dateStr;
                        showAllTopSessions = false;
                        fetchTokenStats();
                    }

                    function clearSelectedTrendDate() {
                        if (!selectedTrendDate) return;
                        selectedTrendDate = null;
                        currentBreakdownScope = 'period';
                        showAllTopSessions = false;
                        syncBreakdownScopeUI();
                        fetchTokenStats();
                    }

                    function toggleExpandAllSessions() {
                        showAllTopSessions = !showAllTopSessions;
                        if (tokenStatsData) {
                            renderTopSessions(tokenStatsData.topConversations || [], tokenStatsData);
                        }
                    }

                    function updateDynamicKpiCard(report, forcedRange) {
                        if (!report || !report.summary) return;
                        const r = forcedRange || report.timeRange || 'today';
                        let dynData = report.summary.thisWeek || {};
                        let dynTitle = msg('tokenStatsThisWeek');
                        let dynBadge = '📅 Week';
                        let dynBadgeClass = 'token-badge week';

                        if (r === 'yesterday') {
                            dynData = report.summary.yesterday || {};
                            dynTitle = msg('tokenStatsYesterday');
                            dynBadge = '⏮ Yesterday';
                            dynBadgeClass = 'token-badge yesterday';
                        } else if (r === '7d') {
                            dynData = report.summary.last7d || {};
                            dynTitle = msg('tokenStatsLast7Days');
                            dynBadge = '📊 7 Days';
                            dynBadgeClass = 'token-badge range7d';
                        } else if (r === '30d') {
                            dynData = report.summary.last30d || {};
                            dynTitle = msg('tokenStatsLast30Days');
                            dynBadge = '📆 30 Days';
                            dynBadgeClass = 'token-badge range30d';
                        }

                        const dynTitleEl = document.getElementById('kpiDynamicTitle');
                        if (dynTitleEl) dynTitleEl.textContent = dynTitle;
                        const dynBadgeEl = document.getElementById('kpiDynamicBadge');
                        if (dynBadgeEl) {
                            dynBadgeEl.textContent = dynBadge;
                            dynBadgeEl.className = dynBadgeClass;
                        }

                        const dynBilled = (dynData.inputTokens || 0) + (dynData.outputTokens || 0);
                        const dynGross = dynBilled + (dynData.cacheReadTokens || 0);
                        document.getElementById('kpiWeekGross').textContent = formatTokens(dynGross);
                        document.getElementById('kpiWeekBilled').textContent = formatTokens(dynBilled);
                        document.getElementById('kpiWeekPrompt').textContent = formatTokens(dynData.inputTokens || 0);
                        document.getElementById('kpiWeekCompletion').textContent = formatTokens(dynData.outputTokens || 0);
                        document.getElementById('kpiWeekCache').textContent = formatTokens(dynData.cacheReadTokens || 0);
                        document.getElementById('kpiWeekSteps').textContent = (dynData.stepCount || 0).toLocaleString();
                        document.getElementById('kpiWeekHitRate').textContent = (dynData.cacheHitRate || 0) + '%';
                    }

                    function formatTokens(num) {
                        if (!num || isNaN(num)) return '0';
                        if (num >= 1000000000) return (num / 1000000000).toFixed(2) + 'B';
                        if (num >= 1000000) return (num / 1000000).toFixed(2) + 'M';
                        if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
                        return Number(num).toLocaleString();
                    }

                    function renderTokenStats(report) {
                        if (!report) return;
                        tokenStatsData = report;
                        tokenStatsLoaded = true;

                        const btn = document.getElementById('btnRefreshTokens');
                        if (btn) btn.style.opacity = '1';

                        // Scan time
                        const timeEl = document.getElementById('tokenLastScanTime');
                        if (timeEl && report.lastScanTime) {
                            const d = new Date(report.lastScanTime);
                            timeEl.textContent = '🕒 ' + d.toLocaleTimeString();
                        }

                        // KPI: Today
                        const today = report.summary.today || {};
                        const todayBilled = (today.inputTokens || 0) + (today.outputTokens || 0);
                        const todayGross = todayBilled + (today.cacheReadTokens || 0);
                        document.getElementById('kpiTodayGross').textContent = formatTokens(todayGross);
                        document.getElementById('kpiTodayBilled').textContent = formatTokens(todayBilled);
                        document.getElementById('kpiTodayPrompt').textContent = formatTokens(today.inputTokens || 0);
                        document.getElementById('kpiTodayCompletion').textContent = formatTokens(today.outputTokens || 0);
                        document.getElementById('kpiTodayCache').textContent = formatTokens(today.cacheReadTokens || 0);
                        document.getElementById('kpiTodaySteps').textContent = (today.stepCount || 0).toLocaleString();
                        document.getElementById('kpiTodayHitRate').textContent = (today.cacheHitRate || 0) + '%';

                        // KPI: Dynamic period card (Today->This Week, Yesterday->Yesterday, 7d->Last 7 Days, 30d->Last 30 Days)
                        updateDynamicKpiCard(report);

                        // KPI: All Time
                        const all = report.summary.allTime || {};
                        const allBilled = (all.inputTokens || 0) + (all.outputTokens || 0);
                        const allGross = allBilled + (all.cacheReadTokens || 0);
                        document.getElementById('kpiAllTimeGross').textContent = formatTokens(allGross);
                        document.getElementById('kpiAllTimeBilled').textContent = formatTokens(allBilled);
                        document.getElementById('kpiAllPrompt').textContent = formatTokens(all.inputTokens || 0);
                        document.getElementById('kpiAllCompletion').textContent = formatTokens(all.outputTokens || 0);
                        document.getElementById('kpiAllCache').textContent = formatTokens(all.cacheReadTokens || 0);
                        document.getElementById('kpiAllConvsSteps').textContent = (report.totalConversations || 0).toLocaleString() + ' / ' + (all.stepCount || 0).toLocaleString();
                        document.getElementById('kpiAllHitRate').textContent = (all.cacheHitRate || 0) + '%';

                        // Sync drill-down date and breakdown scope state
                        selectedTrendDate = report.selectedDate || null;
                        currentBreakdownScope = report.breakdownScope === 'all' ? 'all' : 'period';
                        syncBreakdownScopeUI();

                        // Trend card title binding
                        const titleEl = document.getElementById('tokenTrendTitle');
                        const trendHintEl = document.getElementById('tokenTrendHint');
                        let rangeLabel = msg('tokenStatsRangeToday');
                        if (report.timeRange === 'yesterday') rangeLabel = msg('tokenStatsRangeYesterday');
                        else if (report.timeRange === '7d') rangeLabel = msg('tokenStatsRange7d');
                        else if (report.timeRange === '30d') rangeLabel = msg('tokenStatsRange30d');

                        if (titleEl) {
                            if (report.trendType === 'hourly') {
                                titleEl.textContent = '📈 ' + msg('tokenStatsHourlyTrends') + ' (' + rangeLabel + ')';
                            } else {
                                titleEl.textContent = '📈 ' + msg('tokenStatsDailyTrends') + ' (' + rangeLabel + ')';
                            }
                        }
                        if (trendHintEl) {
                            trendHintEl.textContent = report.trendType === 'daily' ? ('💡 ' + msg('tokenStatsClickToDrillDown')) : '';
                        }

                        const scopeLabel = selectedTrendDate ? selectedTrendDate : rangeLabel;
                        const breakdownLabel = currentBreakdownScope === 'all' ? msg('tokenStatsAllTime') : scopeLabel;
                        const activeSessCount = report.totalActiveConversations != null
                            ? report.totalActiveConversations
                            : (report.topConversations || []).length;

                        // Model/Project/Session title binding
                        const modelTitleEl = document.getElementById('tokenModelRankingTitle');
                        if (modelTitleEl) {
                            modelTitleEl.textContent = '🤖 ' + msg('tokenStatsModelRanking') + ' (' + scopeLabel + ')';
                        }
                        const projTitleEl = document.getElementById('tokenProjectRankingTitle');
                        if (projTitleEl) {
                            projTitleEl.textContent = '📁 ' + msg('tokenStatsProjectRanking') + ' (' + breakdownLabel + ')';
                        }
                        const sessTitleEl = document.getElementById('tokenTopSessionsTitle');
                        if (sessTitleEl) {
                            sessTitleEl.textContent = '🔥 ' + msg('tokenStatsActiveSessions') + ' (' + breakdownLabel + ' · ' + activeSessCount + ')';
                        }

                        const resetBtnHtml = selectedTrendDate
                            ? '<button class="token-drilldown-reset" onclick="clearSelectedTrendDate()">✕ ' + msg('tokenStatsBackToRange') + '</button>'
                            : '';
                        const modelActionsEl = document.getElementById('tokenModelHeaderActions');
                        if (modelActionsEl) modelActionsEl.innerHTML = resetBtnHtml;
                        const sessActionsEl = document.getElementById('tokenSessionHeaderActions');
                        if (sessActionsEl) sessActionsEl.innerHTML = resetBtnHtml;

                        // Chart: Trends (hourly or daily)
                        renderTrendsChart(report.trends || [], report.trendType || 'hourly', selectedTrendDate);

                        // Model Ranking
                        renderModelRanking(report.modelRanking || []);

                        // Projects Ranking
                        renderProjectRanking(report.projectRanking || []);

                        // Top Sessions
                        renderTopSessions(report.topConversations || [], report);
                    }

                    function getModelLogoSvg(modelName) {
                        const name = (modelName || '').toLowerCase();
                        if (name.includes('gemini') || name.includes('argon') || name.includes('carbon')) {
                            return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none"><path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" fill="#3186FF"/><path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" fill="url(#gemini-g0)"/><path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" fill="url(#gemini-g1)"/><path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" fill="url(#gemini-g2)"/><defs><linearGradient id="gemini-g0" x1="7" y1="15.5" x2="11" y2="12" gradientUnits="userSpaceOnUse"><stop stop-color="#08B962"/><stop offset="1" stop-color="#08B962" stop-opacity="0"/></linearGradient><linearGradient id="gemini-g1" x1="8" y1="5.5" x2="11.5" y2="11" gradientUnits="userSpaceOnUse"><stop stop-color="#F94543"/><stop offset="1" stop-color="#F94543" stop-opacity="0"/></linearGradient><linearGradient id="gemini-g2" x1="3.5" y1="13.5" x2="17.5" y2="12" gradientUnits="userSpaceOnUse"><stop stop-color="#FABC12"/><stop offset=".46" stop-color="#FABC12" stop-opacity="0"/></linearGradient></defs></svg>';
                        }
                        if (name.includes('claude') || name.includes('anthropic') || name.includes('sonnet') || name.includes('haiku') || name.includes('opus')) {
                            return '<svg viewBox="0 0 24 24" width="14" height="14" fill="#D97757"><path d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"/></svg>';
                        }
                        if (name.includes('gpt') || name.includes('openai') || name.includes('o1') || name.includes('o3') || name.includes('chatgpt')) {
                            return '<svg viewBox="0 0 24 24" width="14" height="14" fill="#10A37F"><path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 8.487a4.47 4.47 0 0 1 2.346-1.974V12.1a.776.776 0 0 0 .387.683l5.843 3.37-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 8.487zm16.597 3.855l-5.843-3.37 2.02-1.168a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.674a.79.79 0 0 0-.402-.684zm2.02-3.689l-.141-.085-4.784-2.759a.776.776 0 0 0-.78 0L9.409 9.178V6.845a.08.08 0 0 1 .033-.062L14.28 3.99a4.5 4.5 0 0 1 6.677 4.663zM8.306 15.421l-2.02-1.168a.071.071 0 0 1-.038-.052V8.618a4.494 4.494 0 0 1 7.37-3.453l-.142.08-4.778 2.758a.795.795 0 0 0-.392.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.607 1.5-2.602-1.5z"/></svg>';
                        }
                        if (name.includes('deepseek')) {
                            return '<svg viewBox="0 0 24 24" width="14" height="14" fill="#4D6BFE"><path d="M23.748 4.482c-.254-.124-.364.113-.512.234-.051.039-.094.09-.137.136-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.156-.708-.311-.955-.65-.172-.241-.219-.51-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.093.172.187.129.323-.082.28-.18.552-.266.833-.055.179-.137.217-.329.14a5.526 5.526 0 01-1.736-1.18c-.857-.828-1.631-1.742-2.597-2.458a11.365 11.365 0 00-.689-.471c-.985-.957.13-1.743.388-1.836.27-.098.093-.432-.779-.428-.872.004-1.67.295-2.687.684a3.055 3.055 0 01-.465.137 9.597 9.597 0 00-2.883-.102c-1.885.21-3.39 1.102-4.497 2.623C.082 8.606-.231 10.684.152 12.85c.403 2.284 1.569 4.175 3.36 5.653 1.858 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.133-.284 4.994-1.86.47.234.962.327 1.78.397.63.059 1.236-.03 1.705-.128.735-.156.684-.837.419-.961-2.155-1.004-1.682-.595-2.113-.926 1.096-1.296 2.746-2.642 3.392-7.003.05-.347.007-.565 0-.845-.004-.17.035-.237.23-.256a4.173 4.173 0 001.545-.475c1.396-.763 1.96-2.015 2.093-3.517.02-.23-.004-.467-.247-.588zM11.581 18c-2.089-1.642-3.102-2.183-3.52-2.16-.392.024-.321.471-.235.763.09.288.207.486.371.739.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.167-1.361-.802-2.5-1.86-3.301-3.307-.774-1.393-1.224-2.887-1.298-4.482-.02-.386.093-.522.477-.592a4.696 4.696 0 011.529-.039c2.132.312 3.946 1.265 5.468 2.774.868.86 1.525 1.887 2.202 2.891.72 1.066 1.494 2.082 2.48 2.914.348.292.625.514.891.677-.802.09-2.14.11-3.054-.614zm1-6.44a.306.306 0 01.415-.287.302.302 0 01.2.288.306.306 0 01-.31.307.303.303 0 01-.304-.308zm3.11 1.596c-.2.081-.399.151-.59.16a1.245 1.245 0 01-.798-.254c-.274-.23-.47-.358-.552-.758a1.73 1.73 0 01.016-.588c.07-.327-.008-.537-.239-.727-.187-.156-.426-.199-.688-.199a.559.559 0 01-.254-.078c-.11-.054-.2-.19-.114-.358.028-.054.16-.186.192-.21.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.391.451.462.576.685.914.176.265.336.537.445.848.067.195-.019.354-.25.452z"/></svg>';
                        }
                        if (name.includes('qwen')) {
                            return '<svg viewBox="0 0 24 24" width="14" height="14" fill="#082DFF"><path d="M19.713 2.825h-5.907c0-.251-.066-.503-.196-.728L12.819.728A1.46 1.46 0 0 0 11.559 0h-1.58c-.52 0-1 .275-1.26.728l-2.42 4.19a1.45 1.45 0 0 0 0 1.453l.791 1.37c.26.448.74.727 1.26.727h11.36c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451l-.79-1.37a1.46 1.46 0 0 0-1.26-.728zM.195 9.905l2.951 5.115a1.46 1.46 0 0 0-.531.531l-.791 1.37a1.45 1.45 0 0 0 0 1.452l.79 1.37c.26.448.74.727 1.26.727h4.84c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451L5.086 7.083a1.46 1.46 0 0 0-1.26-.728h-1.58c-.52 0-1 .276-1.26.728l-.79 1.37a1.45 1.45 0 0 0 0 1.452m15.888 13.367 2.951-5.115c.217.125.469.196.728.196h1.582c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451l-2.42-4.191a1.46 1.46 0 0 0-1.259-.728h-1.582c-.52 0-1 .276-1.259.728l-5.678 9.838a1.45 1.45 0 0 0 0 1.452l.79 1.37c.26.448.74.727 1.26.727h1.582c.52 0 1-.275 1.26-.728z"/></svg>';
                        }
                        if (name.includes('mistral') || name.includes('codestral')) {
                            return '<svg viewBox="0 0 24 24" width="14" height="14"><path d="M3.428 3.4h3.429v3.428H3.428V3.4zm13.714 0h3.43v3.428h-3.43V3.4z" fill="#FFD700"/><path d="M3.428 6.828h6.857v3.429H3.429V6.828zm10.286 0h6.857v3.429h-6.857V6.828z" fill="#FFAF00"/><path d="M3.428 10.258h17.144v3.428H3.428v-3.428z" fill="#FF8205"/><path d="M3.428 13.686h3.429v3.428H3.428v-3.428zm6.858 0h3.429v3.428h-3.429v-3.428zm6.856 0h3.43v3.428h-3.43v-3.428z" fill="#FA500F"/><path d="M0 17.114h10.286v3.429H0v-3.429zm13.714 0H24v3.429H13.714v-3.429z" fill="#E10500"/></svg>';
                        }
                        if (name.includes('llama') || name.includes('meta')) {
                            return '<svg viewBox="0 0 24 24" width="14" height="14" fill="#0082FB"><path d="M12 14.6c-2.3 0-4.3-1.6-4.9-3.8.6-2.2 2.6-3.8 4.9-3.8s4.3 1.6 4.9 3.8c-.6 2.2-2.6 3.8-4.9 3.8M12 5C8 5 4.6 7.6 3.4 11.4c-.2.6-.2 1.3 0 1.9 1.2 3.8 4.6 6.4 8.6 6.4s7.4-2.6 8.6-6.4c.2-.6.2-1.3 0-1.9C19.4 7.6 16 5 12 5Z"/></svg>';
                        }
                        return '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" style="opacity:0.75;"><path d="M9 2L10.5 6.5L15 8L10.5 9.5L9 14L7.5 9.5L3 8L7.5 6.5L9 2ZM17 12L18 15L21 16L18 17L17 20L16 17L13 16L16 15L17 12Z"/></svg>';
                    }

                    function renderModelRanking(models) {
                        const tbody = document.getElementById('tokenModelTableBody');
                        if (!tbody) return;
                        if (!models || models.length === 0) {
                            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-secondary);">' + msg('tokenStatsNoData') + '</td></tr>';
                            return;
                        }

                        const maxModelTotal = models[0].totalTokens || 1;
                        let html = '';
                        models.forEach((m, idx) => {
                            const pct = Math.max(3, Math.min(100, Math.round((m.totalTokens / maxModelTotal) * 100)));
                            const billed = m.billedTokens || (m.inputTokens + m.outputTokens);
                            const gross = m.totalTokens || (billed + m.cacheReadTokens);
                            const tip = 'Model: ' + m.modelName + '<br/>' +
                                msg('tokenStatsTotalTokens') + ': ' + formatTokens(gross) + '<br/>' +
                                msg('tokenStatsTotalBilled') + ': ' + formatTokens(billed) + ' (' + formatTokens(m.inputTokens) + ' in, ' + formatTokens(m.outputTokens) + ' out)<br/>' +
                                msg('tokenStatsCacheTokens') + ': ' + formatTokens(m.cacheReadTokens) + ' (' + m.cacheHitRate + '%)<br/>' +
                                msg('tokenStatsStepCount') + ': ' + m.stepCount;

                            html += '<tr onmouseenter="showCustomTooltip(event, this)" onmouseleave="hideCustomTooltip()" data-tooltip="' + tip.replace(/"/g, '&quot;') + '">' +
                                '<td style="color:var(--text-secondary);font-weight:600;">' + (idx + 1) + '</td>' +
                                '<td>' +
                                    '<div style="display:flex;align-items:center;gap:6px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px;" title="' + m.modelName + '">' +
                                        '<span class="token-model-icon-box">' + getModelLogoSvg(m.modelName) + '</span>' +
                                        '<span style="overflow:hidden;text-overflow:ellipsis;">' + m.modelName + '</span>' +
                                    '</div>' +
                                    '<div class="token-proj-bar" style="width:' + pct + '%;"></div>' +
                                '</td>' +
                                '<td style="text-align:right;">' +
                                    '<div style="font-weight:600;">' + formatTokens(gross) + ' <span style="font-size:11px;color:var(--text-secondary);font-weight:normal;">(' + m.percentage + '%)</span></div>' +
                                    '<div style="font-size:10px;color:var(--text-secondary);">' + msg('tokenStatsTotalBilled') + ': ' + formatTokens(billed) + ' (' + formatTokens(m.inputTokens) + ' in / ' + formatTokens(m.outputTokens) + ' out)</div>' +
                                '</td>' +
                                '<td style="text-align:right;">' +
                                    '<div style="font-size:11px;color:#10b981;font-weight:600;">⚡ ' + formatTokens(m.cacheReadTokens) + '</div>' +
                                    '<div style="font-size:10px;color:#10b981;font-weight:600;">' + m.cacheHitRate + '%</div>' +
                                '</td>' +
                                '<td style="text-align:right;color:var(--text-secondary);font-size:12px;">' + m.stepCount + '</td>' +
                            '</tr>';
                        });
                        tbody.innerHTML = html;
                    }

                    function renderTrendsChart(trends, trendType, activeSelectedDate) {
                        const container = document.getElementById('tokenChartContainer');
                        if (!container) return;
                        if (!trends || trends.length === 0) {
                            container.innerHTML = '<div style="margin:auto;color:var(--text-secondary);">' + msg('tokenStatsNoData') + '</div>';
                            return;
                        }

                        let maxVal = 1;
                        trends.forEach(t => {
                            const billed = (t.inputTokens || 0) + (t.outputTokens || 0);
                            const cache = (t.cacheReadTokens || 0);
                            const gross = billed + cache;
                            if (gross > maxVal) maxVal = gross;
                        });

                        const chartHeight = 52;
                        let html = '';
                        trends.forEach((t, idx) => {
                            const billed = (t.inputTokens || 0) + (t.outputTokens || 0);
                            const cache = (t.cacheReadTokens || 0);
                            const gross = billed + cache;
                            const billedH = Math.max(billed > 0 ? 2 : 0, Math.round((billed / maxVal) * chartHeight));
                            const cacheH = Math.max(cache > 0 ? 2 : 0, Math.round((cache / maxVal) * chartHeight));

                            let showLabel = false;
                            if (trendType === 'hourly') {
                                // 24-hour labels: 00:00, 04:00, 08:00, 12:00, 16:00, 20:00, 23:00
                                showLabel = (idx % 4 === 0) || (idx === 23);
                            } else if (trends.length <= 10) {
                                showLabel = true;
                            } else {
                                const step = trends.length > 14 ? 5 : 2;
                                const distFromEnd = trends.length - 1 - idx;
                                showLabel = (distFromEnd % step === 0) || (idx === 0 && distFromEnd >= step - 1);
                            }

                            const cacheSum = cache + (t.inputTokens || 0);
                            const dayHitRate = cacheSum > 0 ? (Math.round((cache / cacheSum) * 1000) / 10) : 0;

                            let tip = t.subLabel + '<br/>' +
                                msg('tokenStatsTotalTokens') + ': ' + formatTokens(gross) + '<br/>' +
                                msg('tokenStatsTotalBilled') + ': ' + formatTokens(billed) + ' (' + formatTokens(t.inputTokens || 0) + ' in, ' + formatTokens(t.outputTokens || 0) + ' out)<br/>' +
                                msg('tokenStatsCacheTokens') + ': ' + formatTokens(cache) + ' (' + dayHitRate + '%)<br/>' +
                                msg('tokenStatsStepCount') + ': ' + (t.stepCount || 0);

                            if (trendType === 'daily' && t.topSessions && t.topSessions.length > 0) {
                                tip += '<div style="margin-top:5px;padding-top:4px;border-top:1px dashed rgba(127,127,127,0.3);">' +
                                    '<div style="font-weight:600;margin-bottom:2px;">🔥 ' + msg('tokenStatsDailyTop3') + ' (' + (t.sessionCount || t.topSessions.length) + ')</div>';
                                t.topSessions.forEach((ts, i) => {
                                    const shortTitle = ts.title.length > 26 ? (ts.title.slice(0, 26) + '…') : ts.title;
                                    tip += '<div style="font-size:11px;display:flex;justify-content:space-between;gap:10px;">' +
                                        '<span>' + (i + 1) + '. ' + escapeHtml(shortTitle) + '</span>' +
                                        '<span style="font-weight:600;white-space:nowrap;">' + formatTokens(ts.totalTokens) + ' (' + ts.percentage + '%)</span>' +
                                    '</div>';
                                });
                                tip += '</div>';
                            }

                            const isSelected = (trendType === 'daily' && activeSelectedDate && activeSelectedDate === t.key);
                            const colClass = 'token-bar-col' + (isSelected ? ' selected' : '');
                            const clickAttr = trendType === 'daily'
                                ? ' onclick="selectTrendDate(this.dataset.date)" data-date="' + escapeHtml(t.key) + '" style="cursor:pointer;"'
                                : ' style="cursor:default;"';

                            html += '<div class="' + colClass + '"' + clickAttr + ' onmouseenter="showCustomTooltip(event, this)" onmouseleave="hideCustomTooltip()" data-tooltip="' + tip.replace(/"/g, '&quot;') + '">' +
                                '<div class="token-bar-stack">' +
                                    '<div class="bar-cache" style="height:' + cacheH + 'px;"></div>' +
                                    '<div class="bar-billed" style="height:' + billedH + 'px;"></div>' +
                                '</div>' +
                                '<div class="token-bar-date">' + (showLabel ? t.label : '') + '</div>' +
                            '</div>';
                        });
                        container.innerHTML = html;
                    }

                    function renderProjectRanking(projects) {
                        const tbody = document.getElementById('tokenProjectTableBody');
                        if (!tbody) return;
                        if (!projects || projects.length === 0) {
                            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--text-secondary);">' + msg('tokenStatsNoData') + '</td></tr>';
                            return;
                        }

                        const maxProjTotal = projects[0].totalTokens || 1;
                        let html = '';
                        projects.forEach((p, idx) => {
                            const pct = Math.max(3, Math.min(100, Math.round((p.totalTokens / maxProjTotal) * 100)));
                            const billed = p.billedTokens != null ? p.billedTokens : (p.inputTokens + p.outputTokens);
                            const pctLabel = p.percentage != null ? ' <span style="font-size:11px;color:var(--text-secondary);font-weight:normal;">(' + p.percentage + '%)</span>' : '';
                            const tip = escapeHtml(p.projectName) + '<br/>' +
                                msg('tokenStatsTotalTokens') + ': ' + formatTokens(p.totalTokens) + '<br/>' +
                                msg('tokenStatsTotalBilled') + ': ' + formatTokens(billed) + ' (' + formatTokens(p.inputTokens) + ' in, ' + formatTokens(p.outputTokens) + ' out)<br/>' +
                                msg('tokenStatsCacheTokens') + ': ' + formatTokens(p.cacheReadTokens) + '<br/>' +
                                msg('tokenStatsStepCount') + ': ' + p.stepCount;
                            html += '<tr onmouseenter="showCustomTooltip(event, this)" onmouseleave="hideCustomTooltip()" data-tooltip="' + tip.replace(/"/g, '&quot;') + '">' +
                                '<td style="color:var(--text-secondary);font-weight:600;">' + (idx + 1) + '</td>' +
                                '<td>' +
                                    '<div style="font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:180px;" title="' + escapeHtml(p.projectName) + '">' + escapeHtml(p.projectName) + '</div>' +
                                    '<div class="token-proj-bar" style="width:' + pct + '%;"></div>' +
                                '</td>' +
                                '<td style="text-align:right;">' +
                                    '<div style="font-weight:600;">' + formatTokens(p.totalTokens) + pctLabel + '</div>' +
                                    '<div style="font-size:10px;color:var(--text-secondary);">' + msg('tokenStatsTotalBilled') + ': ' + formatTokens(billed) + ' · <span style="color:#10b981;">⚡ ' + formatTokens(p.cacheReadTokens) + '</span></div>' +
                                '</td>' +
                                '<td style="text-align:right;color:var(--text-secondary);">' + p.conversationCount + '</td>' +
                            '</tr>';
                        });
                        tbody.innerHTML = html;
                    }

                    function renderTopSessions(sessions, report) {
                        const tbody = document.getElementById('tokenSessionsTableBody');
                        if (!tbody) return;
                        if (!sessions || sessions.length === 0) {
                            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--text-secondary);">' + msg('tokenStatsNoData') + '</td></tr>';
                            return;
                        }

                        const maxSessTotal = sessions[0].totalTokens || 1;
                        const visibleSessions = showAllTopSessions ? sessions : sessions.slice(0, 20);
                        const isSingleDayView = report && report.breakdownScope !== 'all' && (report.selectedDate || report.timeRange === 'today' || report.timeRange === 'yesterday');

                        let html = '';
                        visibleSessions.forEach((s, idx) => {
                            const barPct = Math.max(3, Math.min(100, Math.round((s.totalTokens / maxSessTotal) * 100)));
                            const billed = s.billedTokens != null ? s.billedTokens : (s.inputTokens + s.outputTokens);
                            const pctLabel = s.percentage != null ? ' <span style="font-size:11px;color:var(--text-secondary);font-weight:normal;">(' + s.percentage + '%)</span>' : '';
                            const tip = 'ID: ' + escapeHtml(s.conversationId) + '<br/>' +
                                escapeHtml(s.title) + '<br/>' +
                                msg('tokenStatsTotalTokens') + ': ' + formatTokens(s.totalTokens) + (s.percentage != null ? (' (' + s.percentage + '%)') : '') + '<br/>' +
                                msg('tokenStatsTotalBilled') + ': ' + formatTokens(billed) + ' (' + formatTokens(s.inputTokens) + ' in, ' + formatTokens(s.outputTokens) + ' out)<br/>' +
                                msg('tokenStatsCacheTokens') + ': ' + formatTokens(s.cacheReadTokens) + '<br/>' +
                                msg('tokenStatsStepCount') + ': ' + s.stepCount;

                            let timeStr = '-';
                            if (isSingleDayView) {
                                timeStr = s.latestHour != null
                                    ? (String(s.latestHour).padStart(2, '0') + ':00')
                                    : (s.lastActiveDate ? s.lastActiveDate.slice(5).replace('-', '/') : '-');
                            } else if (s.lastActiveDate) {
                                timeStr = s.lastActiveDate.slice(5).replace('-', '/');
                            } else if (s.lastModified) {
                                timeStr = new Date(s.lastModified).toLocaleDateString();
                            }

                            html += '<tr onmouseenter="showCustomTooltip(event, this)" onmouseleave="hideCustomTooltip()" data-tooltip="' + tip.replace(/"/g, '&quot;') + '">' +
                                '<td style="color:var(--text-secondary);font-weight:600;">' + (idx + 1) + '</td>' +
                                '<td>' +
                                    '<div style="font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:200px;" title="' + escapeHtml(s.title) + '">' + escapeHtml(s.title) + '</div>' +
                                    '<div class="token-proj-bar" style="width:' + barPct + '%;"></div>' +
                                    '<div style="font-size:10px;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:200px;margin-top:2px;">' + escapeHtml(s.workspaceName) + '</div>' +
                                '</td>' +
                                '<td style="text-align:right;">' +
                                    '<div style="font-weight:600;">' + formatTokens(s.totalTokens) + pctLabel + '</div>' +
                                    '<div style="font-size:10px;color:var(--text-secondary);">' + msg('tokenStatsTotalBilled') + ': ' + formatTokens(billed) + ' · <span style="color:#10b981;">⚡ ' + formatTokens(s.cacheReadTokens) + '</span></div>' +
                                '</td>' +
                                '<td style="text-align:right;font-size:11px;color:var(--text-secondary);">' +
                                    '<div>' + timeStr + '</div>' +
                                    '<div style="font-size:10px;">' + s.stepCount + ' ' + msg('tokenStatsStepCount') + '</div>' +
                                '</td>' +
                            '</tr>';
                        });

                        if (sessions.length > 20) {
                            const btnText = showAllTopSessions
                                ? msg('tokenStatsCollapseSessions')
                                : (msg('tokenStatsExpandAllSessions') + ' (' + sessions.length + ')');
                            html += '<tr><td colspan="4" style="text-align:center;padding:6px 8px;">' +
                                '<button class="token-expand-btn" onclick="toggleExpandAllSessions()">' + btnText + '</button>' +
                            '</td></tr>';
                        }

                        tbody.innerHTML = html;
                    }

                    function updateViewUI() {
                        const dashContainer = document.getElementById('dashboardViewContainer');
                        const listContainer = document.getElementById('listViewContainer');
                        const tokenContainer = document.getElementById('tokenViewContainer');
                        const toolbarRow = document.getElementById('accountsToolbarRow');
                        const summaryStrip = document.getElementById('summaryStrip');
                        const btnDash = document.getElementById('btnViewDashboard');
                        const btnList = document.getElementById('btnViewList');
                        const btnToken = document.getElementById('btnViewToken');

                        if (currentView === 'dashboard') {
                            if (dashContainer) dashContainer.style.display = 'block';
                            if (listContainer) listContainer.classList.remove('active');
                            if (tokenContainer) tokenContainer.style.display = 'none';
                            if (toolbarRow) toolbarRow.style.display = 'flex';
                            if (summaryStrip) summaryStrip.style.display = 'grid';
                            if (btnDash) btnDash.classList.add('active');
                            if (btnList) btnList.classList.remove('active');
                            if (btnToken) btnToken.classList.remove('active');
                        } else if (currentView === 'list') {
                            if (dashContainer) dashContainer.style.display = 'none';
                            if (listContainer) listContainer.classList.add('active');
                            if (tokenContainer) tokenContainer.style.display = 'none';
                            if (toolbarRow) toolbarRow.style.display = 'flex';
                            if (summaryStrip) summaryStrip.style.display = 'grid';
                            if (btnDash) btnDash.classList.remove('active');
                            if (btnList) btnList.classList.add('active');
                            if (btnToken) btnToken.classList.remove('active');
                            renderListView();
                        } else if (currentView === 'token') {
                            if (dashContainer) dashContainer.style.display = 'none';
                            if (listContainer) listContainer.classList.remove('active');
                            if (tokenContainer) tokenContainer.style.display = 'flex';
                            if (toolbarRow) toolbarRow.style.display = 'none';
                            if (summaryStrip) summaryStrip.style.display = 'none';
                            const drawer = document.getElementById('toolsDrawer');
                            if (drawer) drawer.classList.remove('open');
                            if (btnDash) btnDash.classList.remove('active');
                            if (btnList) btnList.classList.remove('active');
                            if (btnToken) btnToken.classList.add('active');
                            if (!tokenStatsLoaded) {
                                fetchTokenStats();
                            }
                        }
                    }

                    function deleteAccount(id, email) {
                        vscode.postMessage({
                            command: 'delete',
                            accountId: id,
                            email: email
                        });
                    }

                    function showCustomTooltip(e, element) {
                        const content = element.getAttribute('data-tooltip');
                        if (!content) return;
                        const tooltip = document.getElementById('custom-global-tooltip');
                        tooltip.innerHTML = content.split(String.fromCharCode(92) + 'n').join('<br>').split(String.fromCharCode(10)).join('<br>');
                        tooltip.classList.add('visible');
                        moveCustomTooltip(e);
                    }

                    function hideCustomTooltip() {
                        const tooltip = document.getElementById('custom-global-tooltip');
                        tooltip.classList.remove('visible');
                    }

                    function moveCustomTooltip(e) {
                        const tooltip = document.getElementById('custom-global-tooltip');
                        if (!tooltip.classList.contains('visible')) return;
                        
                        let x = e.clientX + 15;
                        let y = e.clientY + 15;
                        
                        const rect = tooltip.getBoundingClientRect();
                        if (x + rect.width > window.innerWidth) {
                            x = window.innerWidth - rect.width - 10;
                        }
                        if (y + rect.height > window.innerHeight) {
                            y = window.innerHeight - rect.height - 10;
                        }
                        
                        tooltip.style.left = x + 'px';
                        tooltip.style.top = y + 'px';
                    }

                    function getQuotaColor(pct) {
                        if (pct > 50) return '#4ade80';
                        if (pct > 20) return '#fbbf24';
                        return '#f87171';
                    }

                    function formatTierBadge(tier) {
                        if (!tier) return { text: 'FREE', cls: 'free' };
                        const low = String(tier).toLowerCase();
                        if (low.includes('ultra')) return { text: 'ULTRA', cls: 'ultra' };
                        if (low.includes('pro') || low.includes('plus')) return { text: 'PRO', cls: '' };
                        if (low.includes('free') || low.includes('standard')) return { text: 'FREE', cls: 'free' };
                        return { text: String(tier).toUpperCase().slice(0, 12), cls: '' };
                    }

                    function formatShortCountdown(rawTime) {
                        if (!rawTime) return { text: '-', overdue: false };
                        const d = new Date(rawTime);
                        if (isNaN(d.getTime())) return { text: String(rawTime), overdue: false };
                        const diff = d.getTime() - Date.now();
                        if (diff <= 0) return { text: msg('reset'), overdue: true };
                        const h = Math.floor(diff / 3600000);
                        const m = Math.floor((diff % 3600000) / 60000);
                        if (h >= 24) {
                            const days = Math.floor(h / 24);
                            return { text: days + 'd' + (h % 24) + 'h', overdue: false };
                        }
                        return { text: h + 'h' + String(m).padStart(2, '0') + 'm', overdue: false };
                    }

                    function parseResetMs(value) {
                        if (value === null || value === undefined || value === '') return 0;
                        let parsed = NaN;
                        if (typeof value === 'number') {
                            parsed = value;
                        } else {
                            const s = String(value).trim();
                            if (!s) return 0;
                            parsed = /^[0-9]+$/.test(s) ? Number(s) : Date.parse(s);
                        }
                        if (!Number.isFinite(parsed) || parsed <= 0) return 0;
                        return parsed < 100000000000 ? parsed * 1000 : parsed;
                    }

                    function extractPoolFromQuota(acc, poolType) {
                        if (!acc || !acc.quota || acc.quota.is_error || acc.quota.is_forbidden) return null;
                        const isGemini = poolType === 'gemini';
                        let pct5h = null;
                        let reset5hRaw = '';
                        let is5hIdle = false;
                        let pctWeekly = null;
                        let resetWeeklyRaw = '';

                        const qGroups = Array.isArray(acc.quota.quota_groups) ? acc.quota.quota_groups : [];
                        if (qGroups.length > 0) {
                            let qg = null;
                            if (isGemini) {
                                qg = qGroups.find(item => {
                                    const dn = (item.displayName || '').toLowerCase().trim();
                                    return dn === 'gemini models' || dn === 'gemini';
                                }) || qGroups.find(item => (item.displayName || '').toLowerCase().includes('gemini'));
                            } else {
                                qg = qGroups.find(item => {
                                    const dn = (item.displayName || '').toLowerCase();
                                    return dn.includes('claude') || dn.includes('gpt') || dn.includes('3p');
                                });
                            }
                            if (qg && Array.isArray(qg.buckets)) {
                                const b5h = qg.buckets.find(bk => {
                                    const w = (bk.window || '').toLowerCase();
                                    const bid = (bk.bucketId || '').toLowerCase();
                                    const is5h = w.includes('5h') || bid.includes('5h') || w.includes('hour') || bid.includes('hour');
                                    return is5h && Boolean((bk.resetTimeRaw || bk.resetTime || '').trim());
                                });
                                const bW = qg.buckets.find(bk => {
                                    const w = (bk.window || '').toLowerCase();
                                    const bid = (bk.bucketId || '').toLowerCase();
                                    return w.includes('week') || bid.includes('week');
                                });
                                if (b5h && typeof b5h.percentage === 'number') {
                                    pct5h = Math.max(0, Math.min(100, Math.round(b5h.percentage)));
                                    reset5hRaw = b5h.resetTimeRaw || b5h.resetTime || '';
                                    const desc = String(b5h.description || '').toLowerCase();
                                    const startedByDesc = desc.includes('used some') || desc.includes('hit your');
                                    const startedByFrac = typeof b5h.remainingFraction === 'number'
                                        ? b5h.remainingFraction < 0.999999
                                        : pct5h < 100;
                                    is5hIdle = !(startedByDesc || startedByFrac);
                                }
                                if (bW && typeof bW.percentage === 'number') {
                                    pctWeekly = Math.max(0, Math.min(100, Math.round(bW.percentage)));
                                    resetWeeklyRaw = bW.resetTimeRaw || bW.resetTime || '';
                                }
                            }
                        }

                        const rawModels = Array.isArray(acc.quota.models) ? compactModelsForDisplay(acc.quota.models) : [];
                        const matchedModels = rawModels.filter(m => {
                            const id = String(m.name || m.model_id || '').toLowerCase();
                            if (isGemini) return id.includes('gemini');
                            return id.includes('claude') || id.includes('gpt') || id.includes('3p');
                        });

                        if (pct5h === null && pctWeekly === null && matchedModels.length > 0) {
                            const m5 = matchedModels.filter(m => m.has_5h && typeof m.percentage === 'number');
                            if (m5.length > 0) {
                                let minM5 = m5[0];
                                m5.forEach(m => { if (m.percentage < minM5.percentage) minM5 = m; });
                                pct5h = Math.max(0, Math.min(100, Math.round(minM5.percentage)));
                                reset5hRaw = minM5.reset_time_raw || minM5.reset_time || '';
                            }
                            let minMW = matchedModels[0];
                            matchedModels.forEach(m => {
                                const curW = m.weekly_percentage !== undefined ? m.weekly_percentage : m.percentage;
                                const bestW = minMW.weekly_percentage !== undefined ? minMW.weekly_percentage : minMW.percentage;
                                if (curW < bestW) minMW = m;
                            });
                            const wkVal = minMW.weekly_percentage !== undefined ? minMW.weekly_percentage : minMW.percentage;
                            if (typeof wkVal === 'number') {
                                pctWeekly = Math.max(0, Math.min(100, Math.round(wkVal)));
                                resetWeeklyRaw = minMW.weekly_reset_time_raw || minMW.weekly_reset_time || (!minMW.has_5h ? (minMW.reset_time_raw || minMW.reset_time || '') : '');
                            }
                        }

                        if (pct5h === null && pctWeekly === null) return null;

                        const eff = (pct5h !== null && pctWeekly !== null)
                            ? Math.min(pct5h, pctWeekly)
                            : (pct5h !== null ? pct5h : pctWeekly);
                        const effPct = Math.max(0, Math.min(100, Math.round(eff)));
                        const displayPct = pct5h !== null ? pct5h : pctWeekly;

                        const reset5hInfo = pct5h !== null ? formatShortCountdown(reset5hRaw) : { text: '-', overdue: false };
                        const resetWeeklyInfo = pctWeekly !== null ? formatShortCountdown(resetWeeklyRaw) : { text: '-', overdue: false };
                        const reset5hAtMs = pct5h !== null ? parseResetMs(reset5hRaw) : 0;
                        const resetWeeklyAtMs = pctWeekly !== null ? parseResetMs(resetWeeklyRaw) : 0;

                        const limitBy5h = pct5h !== null && (pctWeekly === null || pct5h <= pctWeekly);
                        const limitResetInfo = limitBy5h ? reset5hInfo : resetWeeklyInfo;

                        let subText = '';
                        if (pct5h !== null && pctWeekly !== null) {
                            subText = '5H ' + pct5h + '% (' + reset5hInfo.text + ') · WK ' + pctWeekly + '% (' + resetWeeklyInfo.text + ')';
                        } else if (pctWeekly !== null) {
                            subText = 'WK ' + pctWeekly + '% (' + resetWeeklyInfo.text + ')';
                        } else {
                            subText = '5H ' + pct5h + '% (' + reset5hInfo.text + ')';
                        }

                        return {
                            pct: effPct,
                            effPct: effPct,
                            displayPct: displayPct,
                            pct5h: pct5h,
                            is5hIdle: is5hIdle,
                            reset5hText: reset5hInfo.text,
                            reset5hAtMs: reset5hAtMs,
                            pctWeekly: pctWeekly,
                            resetWeeklyText: resetWeeklyInfo.text,
                            resetWeeklyAtMs: resetWeeklyAtMs,
                            resetText: limitResetInfo.text,
                            isOverdue: limitResetInfo.overdue,
                            subText: subText,
                            color: getQuotaColor(displayPct !== null ? displayPct : effPct)
                        };
                    }

                    function quotaDot(pct) {
                        if (pct === null || pct === undefined) return '⚪';
                        return pct > 50 ? '🟢' : (pct > 20 ? '🟡' : '🔴');
                    }

                    function tooltipPoolLine(label, pool, isGemini) {
                        if (!pool || (pool.pct5h === null && pool.pctWeekly === null)) {
                            return '⚪ ' + label + '  No data';
                        }
                        const dotPct = pool.displayPct !== null ? pool.displayPct : pool.effPct;
                        const parts = [];
                        if (pool.pct5h !== null) {
                            parts.push('5H ' + pool.pct5h + '% (' + (pool.is5hIdle ? 'Chưa bật' : pool.reset5hText) + ')');
                        } else if (isGemini) {
                            parts.push('5H Idle');
                        }
                        if (pool.pctWeekly !== null) {
                            parts.push('WK ' + pool.pctWeekly + '% (' + pool.resetWeeklyText + ')');
                        }
                        return quotaDot(dotPct) + ' ' + label + '  ' + parts.join(' · ');
                    }

                    function buildUnifiedTooltip(uq) {
                        return tooltipPoolLine('Gemini', uq && uq.gemini, true) +
                            String.fromCharCode(10) +
                            tooltipPoolLine('Claude', uq && uq.claude, false);
                    }

                    function getUnifiedQuotas(acc) {
                        if (!acc || !acc.quota) {
                            return {
                                state: (acc && acc.isCurrent) ? 'loading' : 'pending',
                                gemini: null,
                                claude: null,
                                errorMessage: '',
                                errorStatus: 0
                            };
                        }
                        if (acc.quota.is_forbidden) {
                            return { state: 'forbidden', gemini: null, claude: null, errorMessage: 'HTTP 403 Forbidden', errorStatus: 403 };
                        }
                        if (acc.quota.is_error) {
                            return {
                                state: 'error',
                                gemini: null,
                                claude: null,
                                errorMessage: acc.quota.error_message || 'Unknown error',
                                errorStatus: acc.quota.error_status || 0
                            };
                        }
                        return {
                            state: 'ready',
                            gemini: extractPoolFromQuota(acc, 'gemini'),
                            claude: extractPoolFromQuota(acc, 'claude'),
                            errorMessage: '',
                            errorStatus: 0
                        };
                    }

                    function passesAccountFilter(acc, qInfo) {
                        if (accountSearch) {
                            const hay = ((acc.email || '') + ' ' + (acc.name || '')).toLowerCase();
                            if (!hay.includes(accountSearch)) return false;
                        }
                        if (accountFilter === 'all') return true;
                        const gPct = qInfo.gemini ? qInfo.gemini.pct : -1;
                        const cPct = qInfo.claude ? qInfo.claude.pct : -1;
                        const maxPct = Math.max(gPct, cPct);
                        if (accountFilter === 'ready') {
                            return qInfo.state === 'ready' && maxPct > 5;
                        }
                        if (accountFilter === 'low') {
                            return qInfo.state === 'forbidden' || qInfo.state === 'error' || (qInfo.state === 'ready' && maxPct <= 20);
                        }
                        return true;
                    }

                    function weeklySortSource(uq) {
                        if (!uq) return null;
                        if (uq.gemini && uq.gemini.pctWeekly !== null) return uq.gemini;
                        if (uq.claude && uq.claude.pctWeekly !== null) return uq.claude;
                        return null;
                    }

                    function weeklySortRank(uq) {
                        const src = weeklySortSource(uq);
                        if (!src || src.pctWeekly === null) return 2;
                        return src.pctWeekly > 0 ? 0 : 1;
                    }

                    function compareNullableNumbers(a, b, dir) {
                        const aMissing = a === null || a === undefined || !Number.isFinite(a);
                        const bMissing = b === null || b === undefined || !Number.isFinite(b);
                        if (aMissing && bMissing) return 0;
                        if (aMissing) return 1;
                        if (bMissing) return -1;
                        return (a - b) * dir;
                    }

                    function sortAccountList(list, sortKey, sortOrder) {
                        const out = [...list];
                        const key = normalizeSortKey(sortKey);
                        const order = normalizeSortOrder(sortOrder, key);
                        const dir = order === 'asc' ? 1 : -1;

                        out.sort((a, b) => {
                            const uqA = getUnifiedQuotas(a);
                            const uqB = getUnifiedQuotas(b);
                            let res = 0;

                            if (key === 'wk_reset') {
                                res = weeklySortRank(uqA) - weeklySortRank(uqB);
                                if (res === 0) {
                                    const sA = weeklySortSource(uqA);
                                    const sB = weeklySortSource(uqB);
                                    const tA = (sA && sA.resetWeeklyAtMs > 0) ? sA.resetWeeklyAtMs : null;
                                    const tB = (sB && sB.resetWeeklyAtMs > 0) ? sB.resetWeeklyAtMs : null;
                                    res = compareNullableNumbers(tA, tB, dir);
                                }
                                if (res === 0) {
                                    const wA = weeklySortSource(uqA) ? weeklySortSource(uqA).pctWeekly : null;
                                    const wB = weeklySortSource(uqB) ? weeklySortSource(uqB).pctWeekly : null;
                                    res = compareNullableNumbers(wA, wB, -1);
                                }
                            } else if (key === 'gemini_5h') {
                                const vA = uqA.gemini ? uqA.gemini.pct5h : null;
                                const vB = uqB.gemini ? uqB.gemini.pct5h : null;
                                res = compareNullableNumbers(vA, vB, dir);
                            } else if (key === 'gemini_wk') {
                                const vA = uqA.gemini ? uqA.gemini.pctWeekly : null;
                                const vB = uqB.gemini ? uqB.gemini.pctWeekly : null;
                                res = compareNullableNumbers(vA, vB, dir);
                            } else if (key === 'claude') {
                                const vA = uqA.claude ? uqA.claude.pctWeekly : null;
                                const vB = uqB.claude ? uqB.claude.pctWeekly : null;
                                res = compareNullableNumbers(vA, vB, dir);
                            } else if (key === 'lastActive') {
                                res = compareNullableNumbers(a.last_used || 0, b.last_used || 0, dir);
                            } else if (key === 'tier') {
                                const tA = (a.quota && a.quota.tier) ? String(a.quota.tier) : '';
                                const tB = (b.quota && b.quota.tier) ? String(b.quota.tier) : '';
                                res = tA.localeCompare(tB) * dir;
                            } else if (key === 'email') {
                                res = String(a.email || '').toLowerCase().localeCompare(String(b.email || '').toLowerCase()) * dir;
                            }

                            if (res !== 0) return res;
                            return String(a.email || '').toLowerCase().localeCompare(String(b.email || '').toLowerCase());
                        });
                        return out;
                    }

                    function updateSortControls() {
                        const select = document.getElementById('gridSortSelect');
                        if (select) {
                            const hasOpt = Array.from(select.options || []).some(o => o.value === accountSortKey);
                            select.value = hasOpt ? accountSortKey : 'wk_reset';
                        }
                        document.querySelectorAll('.sort-pill[data-sort-key]').forEach(btn => {
                            btn.classList.toggle('is-active', btn.getAttribute('data-sort-key') === accountSortKey);
                        });
                        ['email', 'tier', 'gemini', 'claude', 'lastActive'].forEach(col => {
                            const icon = document.getElementById('sort-icon-' + col);
                            if (!icon) return;
                            const isActive = col === 'gemini'
                                ? (accountSortKey === 'gemini_5h' || accountSortKey === 'gemini_wk')
                                : (accountSortKey === col);
                            if (isActive) {
                                icon.innerHTML = accountSortOrder === 'asc' ? '▲' : '▼';
                                icon.style.opacity = '1';
                            } else {
                                icon.innerHTML = '↕';
                                icon.style.opacity = '0.35';
                            }
                        });
                    }

                    function renderSummaryBar() {
                        const badge = document.getElementById('headerAccountCountBadge');
                        if (badge) {
                            badge.textContent = accounts.length + (accounts.length === 1 ? ' account' : ' accounts');
                        }
                        const strip = document.getElementById('summaryStrip');
                        if (!strip) return;

                        let readyCount = 0;
                        let expiringCount = 0;
                        let currentAcc = null;
                        let bestGemini = null;
                        let bestClaude = null;
                        const nowMs = Date.now();

                        accounts.forEach(acc => {
                            if (acc.isCurrent) currentAcc = acc;
                            const uq = getUnifiedQuotas(acc);
                            if (uq.state === 'ready') {
                                const maxP = Math.max(uq.gemini ? uq.gemini.pct : 0, uq.claude ? uq.claude.pct : 0);
                                if (maxP > 5) readyCount++;
                                const gVal = uq.gemini ? uq.gemini.displayPct : null;
                                if (gVal !== null && (!bestGemini || gVal > bestGemini.pct || (gVal === bestGemini.pct && acc.isCurrent))) {
                                    bestGemini = { acc: acc, pct: gVal };
                                }
                                const cVal = uq.claude ? uq.claude.pctWeekly : null;
                                if (cVal !== null && (!bestClaude || cVal > bestClaude.pct || (cVal === bestClaude.pct && acc.isCurrent))) {
                                    bestClaude = { acc: acc, pct: cVal };
                                }
                                const wkSrc = weeklySortSource(uq);
                                if (wkSrc && wkSrc.pctWeekly > 0 && wkSrc.resetWeeklyAtMs > nowMs && wkSrc.resetWeeklyAtMs <= nowMs + 86400000) {
                                    expiringCount++;
                                }
                            }
                        });

                        const curTier = currentAcc && currentAcc.quota && currentAcc.quota.tier ? formatTierBadge(currentAcc.quota.tier) : null;
                        const curEmailShort = currentAcc ? escapeHtml(currentAcc.email.split('@')[0]) : '-';
                        const curEmailFull = currentAcc ? escapeHtml(currentAcc.email) : msg('noAccount');

                        const bestGHtml = bestGemini
                            ? '<div class="summary-chip-value" style="color:' + getQuotaColor(bestGemini.pct) + ';">' + bestGemini.pct + '%</div>' +
                              '<div class="summary-chip-sub" title="' + escapeHtml(bestGemini.acc.email) + '">' + escapeHtml(bestGemini.acc.email.split('@')[0]) + '</div>'
                            : '<div class="summary-chip-value">-</div><div class="summary-chip-sub">No cached data</div>';
                        const bestGBtn = (bestGemini && !bestGemini.acc.isCurrent && bestGemini.pct > 0)
                            ? '<button class="teal" style="padding:3px 8px;font-size:10px;" data-id="' + escapeHtml(bestGemini.acc.id) + '" data-email="' + escapeHtml(bestGemini.acc.email) + '" onclick="switchAccount(this.dataset.id, this.dataset.email)">Switch</button>'
                            : '';

                        const bestCHtml = bestClaude
                            ? '<div class="summary-chip-value" style="color:' + getQuotaColor(bestClaude.pct) + ';">' + bestClaude.pct + '%</div>' +
                              '<div class="summary-chip-sub" title="' + escapeHtml(bestClaude.acc.email) + '">' + escapeHtml(bestClaude.acc.email.split('@')[0]) + '</div>'
                            : '<div class="summary-chip-value">-</div><div class="summary-chip-sub">No cached data</div>';
                        const bestCBtn = (bestClaude && !bestClaude.acc.isCurrent && bestClaude.pct > 0)
                            ? '<button class="teal" style="padding:3px 8px;font-size:10px;" data-id="' + escapeHtml(bestClaude.acc.id) + '" data-email="' + escapeHtml(bestClaude.acc.email) + '" onclick="switchAccount(this.dataset.id, this.dataset.email)">Switch</button>'
                            : '';

                        const poolSubHtml = expiringCount > 0
                            ? '<div class="summary-chip-hint">⏰ ' + expiringCount + ' WK sắp reset (&lt;24h)</div>'
                            : '<div class="summary-chip-sub">Gemini &amp; Claude unified</div>';

                        strip.innerHTML =
                            '<div class="summary-chip">' +
                                '<div class="summary-chip-main">' +
                                    '<span class="summary-chip-label">Accounts Pool</span>' +
                                    '<div class="summary-chip-value">' + accounts.length + ' total · <span style="color:#22c55e;">' + readyCount + ' ready</span></div>' +
                                    poolSubHtml +
                                '</div>' +
                            '</div>' +
                            '<div class="summary-chip">' +
                                '<div class="summary-chip-main">' +
                                    '<span class="summary-chip-label">Active Account</span>' +
                                    '<div class="summary-chip-value" title="' + curEmailFull + '">' + curEmailShort + '</div>' +
                                    '<div class="summary-chip-sub">' + curEmailFull + '</div>' +
                                '</div>' +
                                (curTier ? '<span class="tier-pill ' + curTier.cls + '">' + curTier.text + '</span>' : '') +
                            '</div>' +
                            '<div class="summary-chip">' +
                                '<div class="summary-chip-main">' +
                                    '<span class="summary-chip-label">Best Gemini (5H)</span>' +
                                    bestGHtml +
                                '</div>' +
                                bestGBtn +
                            '</div>' +
                            '<div class="summary-chip">' +
                                '<div class="summary-chip-main">' +
                                    '<span class="summary-chip-label">Best Claude (WK)</span>' +
                                    bestCHtml +
                                '</div>' +
                                bestCBtn +
                            '</div>';
                    }

                    function renderQuotaBarHtml(label, pct, resetText, weeklyOnly, isTable, isIdle) {
                        const prefix = isTable ? 'table-pool-' : 'pool-';
                        const fillColor = getQuotaColor(pct);
                        const safePct = Math.max(0, Math.min(100, Math.round(pct)));
                        const pctClass = safePct > 50 ? 'pct-high' : (safePct > 20 ? 'pct-mid' : 'pct-low');
                        const tailText = isIdle ? 'Chưa bật' : (resetText || '-');
                        return '<div class="' + prefix + 'bar' + (weeklyOnly ? ' is-weekly-only' : '') + (isIdle ? ' is-idle-5h' : '') + '" style="--fill-width:' + safePct + '%;--fill-color:' + fillColor + ';">' +
                            '<span class="' + prefix + 'bar-fill" aria-hidden="true"></span>' +
                            '<span class="' + prefix + 'bar-text">' +
                                escapeHtml(label + ' / ') +
                                '<span class="bar-pct ' + pctClass + '">' + safePct + '%</span>' +
                                escapeHtml(' / ' + tailText) +
                            '</span>' +
                        '</div>';
                    }

                    function renderPoolContentsHtml(pool, isTable) {
                        const prefix = isTable ? 'table-pool-' : 'pool-';
                        if (!pool || (pool.pct5h === null && pool.pctWeekly === null)) {
                            return '<div class="' + prefix + 'no-data">No quota data</div>';
                        }
                        const bars = [];
                        const weeklyOnly = pool.pct5h === null;
                        if (pool.pct5h !== null) {
                            bars.push(renderQuotaBarHtml('5H', pool.pct5h, pool.reset5hText, false, isTable, Boolean(pool.is5hIdle)));
                        }
                        if (pool.pctWeekly !== null) {
                            bars.push(renderQuotaBarHtml('WK', pool.pctWeekly, pool.resetWeeklyText, weeklyOnly, isTable, false));
                        }
                        return '<div class="' + prefix + 'bars">' + bars.join('') + '</div>';
                    }

                    function renderPoolRowHtml(label, iconSvg, pool, tooltip) {
                        const tipAttr = tooltip ? (' data-tooltip="' + escapeHtml(tooltip) + '" onmouseenter="showCustomTooltip(event, this)" onmouseleave="hideCustomTooltip()" onmousemove="moveCustomTooltip(event)"') : '';
                        return '<div class="pool-block"' + tipAttr + '>' +
                            '<div class="pool-heading">' + iconSvg + '<span>' + escapeHtml(label) + '</span></div>' +
                            renderPoolContentsHtml(pool, false) +
                        '</div>';
                    }

                    function renderTablePoolCellHtml(pool, qState, errText, tooltip) {
                        if (qState === 'forbidden') {
                            return '<span style="color:#f87171;font-size:11px;">🚫 403</span>';
                        }
                        if (qState === 'error') {
                            return '<span style="color:#f87171;font-size:11px;" title="' + escapeHtml(errText) + '">❌ Error</span>';
                        }
                        if (qState === 'loading' || qState === 'pending') {
                            return '<span style="opacity:0.55;font-size:11px;">' + (qState === 'loading' ? '⏳ Loading' : '💤 Unloaded') + '</span>';
                        }
                        if (!pool) {
                            return '<span style="opacity:0.4;font-size:11px;">-</span>';
                        }
                        const tipAttr = tooltip ? (' data-tooltip="' + escapeHtml(tooltip) + '" onmouseenter="showCustomTooltip(event, this)" onmouseleave="hideCustomTooltip()" onmousemove="moveCustomTooltip(event)"') : '';
                        return '<div class="table-pool-cell"' + tipAttr + '>' +
                            renderPoolContentsHtml(pool, true) +
                        '</div>';
                    }

                    function renderListView() {
                        renderSummaryBar();
                        updateSortControls();
                        const tbody = document.getElementById('accountTableBody');
                        if (!tbody) return;
                        tbody.innerHTML = '';

                        const filtered = accounts.filter(acc => passesAccountFilter(acc, getUnifiedQuotas(acc)));
                        const listHeader = document.getElementById('listCounterHeader');
                        if (listHeader) {
                            listHeader.innerHTML = '# <span style="font-size:10px;opacity:0.6;font-weight:normal;">(' + filtered.length + ')</span>';
                        }

                        if (filtered.length === 0) {
                            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--text-secondary);">' + msg('noAccount') + '</td></tr>';
                            return;
                        }

                        const sortedAccounts = sortAccountList(filtered, accountSortKey, accountSortOrder);
                        sortedAccounts.forEach(acc => {
                            const tr = document.createElement('tr');
                            if (acc.isCurrent) tr.className = 'current-account';

                            const lastUsedDate = new Date(acc.last_used || 0);
                            const lastUsedStr = acc.last_used ? lastUsedDate.toLocaleString('en-US', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '-';
                            const statusDotClass = acc.isCurrent ? 'active' : 'inactive';
                            const statusTitle = acc.isCurrent ? msg('activeStatus') : msg('inactiveStatus');
                            const tierBadge = formatTierBadge(acc.quota && acc.quota.tier);
                            const uq = getUnifiedQuotas(acc);
                            const tooltip = buildUnifiedTooltip(uq);

                            const accSub = (acc.name && acc.name.trim() && acc.name.trim().toLowerCase() !== acc.email.split('@')[0].toLowerCase())
                                ? '<div style="font-size:10px;color:var(--text-secondary);">' + escapeHtml(acc.name) + '</div>'
                                : '';

                            const actionSwitchHtml = !acc.isCurrent
                                ? '<button class="teal icon-btn" title="' + escapeHtml(msg('switchBtn')) + '" data-id="' + escapeHtml(acc.id) + '" data-email="' + escapeHtml(acc.email) + '" onclick="switchAccount(this.dataset.id, this.dataset.email)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="M16 21l4-4-4-4"/><path d="M20 17H4"/></svg></button>'
                                : '<span style="font-size:13px;color:#22c55e;margin-right:6px;font-weight:700;" title="' + escapeHtml(msg('currentAccountLabel')) + '">✓</span>';

                            tr.innerHTML =
                                '<td><span class="status-dot ' + statusDotClass + '" title="' + escapeHtml(statusTitle) + '"></span></td>' +
                                '<td><div style="font-weight:600;">' + escapeHtml(acc.email) + '</div>' + accSub + '</td>' +
                                '<td><span class="tier-pill ' + tierBadge.cls + '">' + tierBadge.text + '</span></td>' +
                                '<td>' + renderTablePoolCellHtml(uq.gemini, uq.state, uq.errorMessage, tooltip) + '</td>' +
                                '<td>' + renderTablePoolCellHtml(uq.claude, uq.state, uq.errorMessage, tooltip) + '</td>' +
                                '<td style="color:var(--text-secondary);font-size:11px;">' + lastUsedStr + '</td>' +
                                '<td style="text-align:right;">' +
                                    '<div class="btn-group" style="justify-content:flex-end;">' +
                                        actionSwitchHtml +
                                        '<button class="secondary icon-btn" title="' + escapeHtml(msg('refreshBtn')) + '" data-id="' + escapeHtml(acc.id) + '" onclick="refreshAccount(this.dataset.id, this)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg></button>' +
                                        '<button class="secondary icon-btn" title="' + escapeHtml(msg('exportTokenBtn')) + '" data-id="' + escapeHtml(acc.id) + '" onclick="exportToken(this.dataset.id)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/></svg></button>' +
                                        '<button class="secondary icon-btn danger-hover" title="' + escapeHtml(msg('deleteBtn')) + '" data-id="' + escapeHtml(acc.id) + '" data-email="' + escapeHtml(acc.email) + '" onclick="deleteAccount(this.dataset.id, this.dataset.email)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg></button>' +
                                    '</div>' +
                                '</td>';
                            tbody.appendChild(tr);
                        });
                    }

                    function render() {
                        renderSummaryBar();
                        updateSortControls();
                        const grid = document.getElementById('accountGridContainer');
                        if (!grid) {
                            updateViewUI();
                            return;
                        }
                        grid.innerHTML = '';

                        ['all', 'ready', 'low'].forEach(f => {
                            const el = document.getElementById('filter' + f.charAt(0).toUpperCase() + f.slice(1) + 'Btn');
                            if (el) el.classList.toggle('active', f === accountFilter);
                        });

                        if (accounts.length === 0) {
                            grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><div class="empty-state-icon">📭</div><p>' + msg('noAccount') + '</p></div>';
                            updateViewUI();
                            return;
                        }

                        const filtered = accounts.filter(acc => passesAccountFilter(acc, getUnifiedQuotas(acc)));
                        if (filtered.length === 0) {
                            grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;padding:36px 20px;"><p>No matching accounts.</p></div>';
                            updateViewUI();
                            return;
                        }

                        const sorted = sortAccountList(filtered, accountSortKey, accountSortOrder);
                        const geminiIcon = getModelLogoSvg('gemini');
                        const claudeIcon = getModelLogoSvg('claude');

                        sorted.forEach(acc => {
                            const card = document.createElement('div');
                            card.className = 'account-card' + (acc.isCurrent ? ' current-account' : '');

                            const uq = getUnifiedQuotas(acc);
                            const tooltip = buildUnifiedTooltip(uq);
                            const tierBadge = formatTierBadge(acc.quota && acc.quota.tier);
                            const lastUsedDate = new Date(acc.last_used || 0);
                            const lastUsedStr = acc.last_used
                                ? lastUsedDate.toLocaleString('en-US', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
                                : '-';

                            let bodyHtml = '';
                            if (uq.state === 'ready') {
                                bodyHtml = '<div class="pool-list">' +
                                    renderPoolRowHtml('Gemini', geminiIcon, uq.gemini, tooltip) +
                                    renderPoolRowHtml('Claude', claudeIcon, uq.claude, tooltip) +
                                '</div>';
                            } else if (uq.state === 'forbidden') {
                                bodyHtml = '<div class="pool-empty-state error">' +
                                    '<span>🚫 HTTP 403 Forbidden</span>' +
                                    '<button class="secondary" style="padding:3px 8px;font-size:11px;" data-id="' + escapeHtml(acc.id) + '" onclick="refreshAccount(this.dataset.id, this)">Retry</button>' +
                                '</div>';
                            } else if (uq.state === 'error') {
                                const errPrefix = uq.errorStatus === 429 ? '⏱️ Rate Limited (429)' : ('❌ ' + escapeHtml(uq.errorMessage));
                                bodyHtml = '<div class="pool-empty-state error">' +
                                    '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + escapeHtml(uq.errorMessage) + '">' + errPrefix + '</span>' +
                                    '<button class="secondary" style="padding:3px 8px;font-size:11px;" data-id="' + escapeHtml(acc.id) + '" onclick="refreshAccount(this.dataset.id, this)">Retry</button>' +
                                '</div>';
                            } else if (uq.state === 'loading') {
                                bodyHtml = '<div class="pool-empty-state">' +
                                    '<span>⏳ ' + escapeHtml(msg('loading')) + '</span>' +
                                    '<button class="secondary" style="padding:3px 8px;font-size:11px;" data-id="' + escapeHtml(acc.id) + '" onclick="refreshAccount(this.dataset.id, this)">↻</button>' +
                                '</div>';
                            } else {
                                bodyHtml = '<div class="pool-empty-state">' +
                                    '<span>💤 ' + escapeHtml(msg('quotaPendingRefresh')) + '</span>' +
                                    '<button class="secondary" style="padding:3px 8px;font-size:11px;" data-id="' + escapeHtml(acc.id) + '" onclick="refreshAccount(this.dataset.id, this)">Load Quota</button>' +
                                '</div>';
                            }

                            const nameDisplay = (acc.name && acc.name.trim()) ? escapeHtml(acc.name.trim()) : '&nbsp;';
                            const switchBtnHtml = acc.isCurrent
                                ? '<button class="secondary" disabled style="padding:4px 10px;font-size:11px;opacity:0.75;">✓ ' + escapeHtml(msg('currentAccountLabel')) + '</button>'
                                : '<button class="teal" style="padding:4px 12px;font-size:11px;" data-id="' + escapeHtml(acc.id) + '" data-email="' + escapeHtml(acc.email) + '" onclick="switchAccount(this.dataset.id, this.dataset.email)">' + escapeHtml(msg('switchBtn')) + '</button>';

                            card.innerHTML =
                                '<div class="account-card-head">' +
                                    '<div class="account-card-ident">' +
                                        '<span class="status-dot ' + (acc.isCurrent ? 'active' : 'inactive') + '"></span>' +
                                        '<div class="account-card-titles">' +
                                            '<div class="account-card-email" title="' + escapeHtml(acc.email) + '">' + escapeHtml(acc.email) + '</div>' +
                                            '<div class="account-card-name">' + nameDisplay + '</div>' +
                                        '</div>' +
                                    '</div>' +
                                    '<div class="account-card-badges">' +
                                        (acc.isCurrent ? '<span class="active-pill">ACTIVE</span>' : '') +
                                        '<span class="tier-pill ' + tierBadge.cls + '">' + tierBadge.text + '</span>' +
                                    '</div>' +
                                '</div>' +
                                bodyHtml +
                                '<div class="account-card-foot">' +
                                    '<span class="account-card-time">' + escapeHtml(msg('lastActiveHeader')) + ': ' + lastUsedStr + '</span>' +
                                    '<div class="btn-group">' +
                                        switchBtnHtml +
                                        '<button class="secondary icon-btn" title="' + escapeHtml(msg('refreshBtn')) + '" data-id="' + escapeHtml(acc.id) + '" onclick="refreshAccount(this.dataset.id, this)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg></button>' +
                                        '<button class="secondary icon-btn" title="' + escapeHtml(msg('exportTokenBtn')) + '" data-id="' + escapeHtml(acc.id) + '" onclick="exportToken(this.dataset.id)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/></svg></button>' +
                                        '<button class="secondary icon-btn danger-hover" title="' + escapeHtml(msg('deleteBtn')) + '" data-id="' + escapeHtml(acc.id) + '" data-email="' + escapeHtml(acc.email) + '" onclick="deleteAccount(this.dataset.id, this.dataset.email)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg></button>' +
                                    '</div>' +
                                '</div>';
                            grid.appendChild(card);
                        });
                        updateViewUI();
                    }
                    let currentSourceAccountId = '__all__';

                    function populateGroupSourceSelect() {
                        const select = document.getElementById('groupSourceSelect');
                        if (!select) return;
                        select.innerHTML = '<option value="__all__">${(0, i18n_1.t)('groupSourceAll')}</option>';
                        accounts.forEach(acc => {
                            const opt = document.createElement('option');
                            opt.value = acc.id;
                            const tierText = (acc.quota && acc.quota.tier) ? \` [\${acc.quota.tier}]\` : '';
                            const currentTag = acc.isCurrent ? ' (' + msg('currentAccountLabel') + ')' : '';
                            opt.textContent = \`\${acc.name || acc.email}\${tierText}\${currentTag}\`;
                            select.appendChild(opt);
                        });
                        select.value = currentSourceAccountId;
                    }

                    // Open group management modal
                    function openGroupManager() {
                        populateGroupSourceSelect();
                        vscode.postMessage({ command: 'getGroupsConfig', sourceAccountId: currentSourceAccountId, prune: true });
                        document.getElementById('groupModal').classList.add('active');
                        renderGroupsList();
                    }

                    function changeGroupSource(val) {
                        currentSourceAccountId = val;
                        vscode.postMessage({ command: 'getGroupsConfig', sourceAccountId: val, prune: true });
                    }

                    function syncFromSelectedSource() {
                        vscode.postMessage({ command: 'getGroupsConfig', sourceAccountId: currentSourceAccountId, prune: true });
                    }

                    // Close group management modal
                    function closeGroupManager() {
                        document.getElementById('groupModal').classList.remove('active');
                    }

                    // Render groups list
                    function renderGroupsList() {
                        const container = document.getElementById('groupsList');
                        if (!groupsConfig || !groupsConfig.groups || groupsConfig.groups.length === 0) {
                            container.innerHTML = \`
                                <div class="empty-state" style="padding: 30px 10px;">
                                    <div class="empty-state-icon" style="font-size: 32px;">📭</div>
                                    <p>\${msg('noGroupConfigured') || 'No configurable model groups'}</p>
                                </div>
                            \`;
                            return;
                        }

                        // Sort ascending by order
                        const sorted = [...groupsConfig.groups].sort((a, b) => (a.order || 0) - (b.order || 0));

                        container.innerHTML = sorted.map((g, index) => {
                            const isFirst = index === 0;
                            const isLast = index === sorted.length - 1;
                            const isChecked = g.enabled !== false;
                            const officialName = g.officialName || g.name;
                            const shortName = g.name || g.officialName;
                            const desc = g.description ? \`<span style="opacity: 0.75;">(\${g.description})</span>\` : '';

                            return \`
                                <div class="group-item-card \${isChecked ? '' : 'disabled-group'}" data-group-id="\${g.id}">
                                    <div class="group-toggle-wrap">
                                        <input type="checkbox" class="group-toggle-checkbox" id="chk-\${g.id}" 
                                            \${isChecked ? 'checked' : ''} 
                                            onchange="toggleGroupEnabled('\${g.id}', this.checked)" title="\${msg('showOnStatusBar') || 'Show in status bar'}">
                                    </div>
                                    <div class="group-info-main">
                                        <div class="group-name-row">
                                            <span class="group-name-label">\${msg('groupShortNameLabel') || 'Short Name'}:</span>
                                            <input type="text" class="group-short-input" value="\${shortName}" 
                                                onchange="updateGroupShortName('\${g.id}', this.value)"
                                                placeholder="\${msg('groupShortNamePlaceholder')}">
                                        </div>
                                        <div class="group-official-desc">
                                            <span class="group-badge">\${officialName}</span>
                                            \${desc}
                                        </div>
                                    </div>
                                    <div class="group-order-controls">
                                        <button class="group-order-btn" onclick="moveGroupOrder('\${g.id}', -1)" \${isFirst ? 'disabled' : ''} title="\${msg('moveUp')}">▲</button>
                                        <button class="group-order-btn" onclick="moveGroupOrder('\${g.id}', 1)" \${isLast ? 'disabled' : ''} title="\${msg('moveDown')}">▼</button>
                                    </div>
                                </div>
                            \`;
                        }).join('');
                    }

                    // Toggle group visibility on status bar
                    function toggleGroupEnabled(groupId, enabled) {
                        const group = groupsConfig.groups.find(g => g.id === groupId);
                        if (group) {
                            group.enabled = enabled;
                            renderGroupsList();
                        }
                    }

                    // Update group short display name
                    function updateGroupShortName(groupId, newName) {
                        const group = groupsConfig.groups.find(g => g.id === groupId);
                        if (group) {
                            group.name = newName.trim() || group.officialName;
                        }
                    }

                    // Adjust group display order
                    function moveGroupOrder(groupId, direction) {
                        const sorted = [...groupsConfig.groups].sort((a, b) => (a.order || 0) - (b.order || 0));
                        const idx = sorted.findIndex(g => g.id === groupId);
                        if (idx < 0) return;
                        const targetIdx = idx + direction;
                        if (targetIdx < 0 || targetIdx >= sorted.length) return;

                        const cur = sorted[idx];
                        const target = sorted[targetIdx];
                        const temp = cur.order || (idx + 1);
                        cur.order = target.order || (targetIdx + 1);
                        target.order = temp;

                        sorted.sort((a, b) => (a.order || 0) - (b.order || 0));
                        sorted.forEach((g, i) => g.order = i + 1);
                        groupsConfig.groups = sorted;

                        renderGroupsList();
                    }

                    // Reset groups to default configuration
                    function resetGroupsToDefault() {
                        vscode.postMessage({ command: 'resetGroups' });
                    }

                    // Save group settings
                    function saveGroups() {
                        vscode.postMessage({ command: 'saveGroups', config: groupsConfig });
                        closeGroupManager();
                    }

                    // Receive messages from extension
                    window.addEventListener('message', event => {
                        const message = event.data;
                        if (message.command === 'groupsConfig') {
                            groupsConfig = message.config;
                            if (message.sourceAccountId) {
                                currentSourceAccountId = message.sourceAccountId;
                                const select = document.getElementById('groupSourceSelect');
                                if (select) select.value = currentSourceAccountId;
                            }
                            renderGroupsList();
                            renderListView();
                        }
                    });

                    let _activeSwitchAckTimer = null;
                    let _activeSwitchDoneTimer = null;
                    let _touchedSwitchBtns = [];

                    function showSwitchNotice(text, isError = true) {
                        let el = document.getElementById('relay-switch-notice');
                        if (!el) {
                            el = document.createElement('div');
                            el.id = 'relay-switch-notice';
                            el.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:99999;max-width:420px;padding:10px 14px;border-radius:8px;font-size:12px;line-height:1.45;box-shadow:0 8px 24px rgba(0,0,0,0.45);border:1px solid rgba(248,113,113,0.5);background:#1f1215;color:#fecaca;';
                            document.body.appendChild(el);
                        }
                        if (!isError) {
                            el.style.borderColor = 'rgba(56,189,248,0.45)';
                            el.style.background = '#0f172a';
                            el.style.color = '#e0f2fe';
                        }
                        el.textContent = text;
                        el.style.display = 'block';
                        setTimeout(() => {
                            if (el) el.style.display = 'none';
                        }, 8000);
                    }

                    function resetSwitchButtons() {
                        if (_activeSwitchAckTimer) {
                            clearTimeout(_activeSwitchAckTimer);
                            _activeSwitchAckTimer = null;
                        }
                        if (_activeSwitchDoneTimer) {
                            clearTimeout(_activeSwitchDoneTimer);
                            _activeSwitchDoneTimer = null;
                        }
                        _touchedSwitchBtns.forEach(({ el, html, wasDisabled }) => {
                            try {
                                el.disabled = wasDisabled;
                                el.style.opacity = '';
                                el.innerHTML = html;
                            } catch (_) {}
                        });
                        _touchedSwitchBtns = [];
                    }

                    function onSwitchAck() {
                        if (_activeSwitchAckTimer) {
                            clearTimeout(_activeSwitchAckTimer);
                            _activeSwitchAckTimer = null;
                        }
                        if (_activeSwitchDoneTimer) {
                            clearTimeout(_activeSwitchDoneTimer);
                        }
                        _activeSwitchDoneTimer = setTimeout(() => {
                            resetSwitchButtons();
                            showSwitchNotice('⚠️ Switch took longer than expected; please check Output → Antigravity Relay.');
                        }, 25000);
                    }

                    function switchAccount(id, email) {
                        resetSwitchButtons();
                        const btns = document.querySelectorAll('button[onclick*="switchAccount"]');
                        btns.forEach(b => {
                            const oc = b.getAttribute('onclick') || '';
                            if (oc.includes(id) || (b.dataset && b.dataset.id === id)) {
                                _touchedSwitchBtns.push({ el: b, html: b.innerHTML, wasDisabled: b.disabled });
                                b.disabled = true;
                                b.style.opacity = '0.6';
                                if (!b.classList.contains('icon-btn')) {
                                    b.textContent = '⏳ Switching...';
                                }
                            }
                        });
                        _activeSwitchAckTimer = setTimeout(() => {
                            resetSwitchButtons();
                            showSwitchNotice('⚠️ No response from Extension Host. If you restarted Extension Host, close this tab and reopen Antigravity Relay from the status bar.');
                        }, 3500);
                        try {
                            vscode.postMessage({ command: 'switch', accountId: id, email: email });
                        } catch (err) {
                            resetSwitchButtons();
                        }
                    }
                    function refreshAccount(id, btn) {
                        if (btn) {
                            const svg = btn.querySelector('svg');
                            if (svg) {
                                svg.classList.add('rotating');
                            } else {
                                btn.style.opacity = '0.5';
                            }
                        }
                        vscode.postMessage({ command: 'refresh', accountId: id });
                    }
                    function refreshAll() {
                        document.querySelectorAll('button[onclick*="refresh"] svg').forEach(el => el.classList.add('rotating'));
                        vscode.postMessage({ command: 'refreshAll' });
                    }
                    function addAccount() {
                        vscode.postMessage({ command: 'addAccount' });
                    }

                    // Token login modal
                    function openTokenLoginModal() {
                        document.getElementById('tokenLoginModal').classList.add('active');
                        document.getElementById('tokenInput').value = '';
                        document.getElementById('tokenInput').focus();
                    }
                    function closeTokenLoginModal() {
                        document.getElementById('tokenLoginModal').classList.remove('active');
                    }
                    function submitTokenLogin() {
                        const token = document.getElementById('tokenInput').value.trim();
                        if (!token) return;
                        vscode.postMessage({ command: 'loginWithToken', token: token });
                        closeTokenLoginModal();
                    }

                    // Export Token
                    function exportToken(accountId) {
                        vscode.postMessage({ command: 'exportToken', accountId: accountId });
                    }

                    // Batch export
                    function batchExport() {
                        vscode.postMessage({ command: 'batchExportTokens' });
                    }

                    // Batch import modal
                    function openBatchImportModal() {
                        document.getElementById('batchImportModal').classList.add('active');
                        document.getElementById('batchImportInput').value = '';
                        document.getElementById('batchImportInput').focus();
                    }
                    function closeBatchImportModal() {
                        document.getElementById('batchImportModal').classList.remove('active');
                    }
                    function submitBatchImport() {
                        const jsonText = document.getElementById('batchImportInput').value.trim();
                        if (!jsonText) return;
                        vscode.postMessage({ command: 'batchImportTokens', jsonText: jsonText });
                        closeBatchImportModal();
                    }

                    render();

                    // Live countdown tick every 30s (0 API calls) so 5H/WK timers update automatically on bars
                    setInterval(() => {
                        if (!document.hidden && currentView !== 'token') {
                            render();
                            if (currentView === 'list') renderListView();
                        }
                    }, 30000);

                    if (typeof document.addEventListener === 'function') {
                        document.addEventListener('visibilitychange', () => {
                            if (!document.hidden && currentView !== 'token') {
                                render();
                                if (currentView === 'list') renderListView();
                            }
                        });
                    }
                </script>
            </body>
            </html>`;
    }
}
exports.DashboardProvider = DashboardProvider;
DashboardProvider.viewType = 'antigravityRelayDashboard';