/**
 * Local-only Studio shell.
 *
 * Preview is the real Y1 simulator. A gallery theme is loaded from the catalog;
 * a local ZIP/folder becomes a spec plus object URLs so the same simulator can
 * render it before anything is submitted.
 */
(function () {
    'use strict';

    /* A first open lands on a theme that uses everything the player can do:
       menu art, player art, the status bar set, the masks and the file icons.
       An empty canvas teaches nobody which slots exist. */
    var DEFAULT_THEME = 'Melody Munchkin';

    /* The players draw the status bar's text in white and ignore the colour a
       theme declares, so every package the Studio builds ships white. */
    var STATUS_TEXT_COLOR = '#ffffff';

    /* Same-origin first: when the handling functions are deployed next to the
       site, /api/* answers without a second hostname in the way. A page can
       still name a different upload host in its meta tag (the hosted gallery
       does), and the worker remains the last resort. */
    var UPLOAD_ORIGIN = (function () {
        var meta = document.querySelector('meta[name="cf-pages-upload-api-origin"]');
        var configured = String(
            (document.documentElement && document.documentElement.getAttribute('data-upload-origin')) ||
            (window.Y1_THEME_UPLOAD_ORIGIN || '') ||
            (meta ? meta.getAttribute('content') : '') ||
            ''
        ).trim();
        if (configured) return configured.replace(/\/+$/, '');
        if (location.protocol === 'file:') return 'https://y1-theme-upload.itsryanspecter.workers.dev';
        return '';
    })();

    /* A dead upload host answers nothing at all, and "Failed to fetch" tells
       the person nothing about what to do next. */
    async function uploadRequest(path, options) {
        try {
            return await fetch(UPLOAD_ORIGIN + path, options);
        } catch (err) {
            throw new Error(
                'The theme upload service did not answer. Your theme is still here: save it to this device, then send the ZIP to the team or try again later.'
            );
        }
    }

    /* The Worker's own message is the most specific thing available, so it wins.
       A status with no body (a dead route, a proxy error page) still has to tell
       the person what they can do about it. */
    function uploadFailureMessage(status, payload) {
        var fromServer = payload && (payload.error || payload.message);
        if (fromServer) return String(fromServer);
        if (status === 400) {
            return 'The upload was rejected as invalid. Check that the package has a config.json and a title and author, then try again.';
        }
        if (status === 401 || status === 403) {
            return 'The upload service could not write to the gallery repository (HTTP ' + status + '). This is a setup problem on the server; save the theme to this device and tell the team.';
        }
        if (status === 404) {
            return 'The theme upload service is not available right now (HTTP 404). Save the theme to this device and try again later, or send the ZIP to the team.';
        }
        if (status === 413) {
            return 'This package is larger than the upload service accepts. Remove unused artwork from the theme and try again.';
        }
        if (status === 429) {
            return 'The gallery is receiving too many submissions right now. Wait a minute and press Send again - your theme is untouched.';
        }
        if (status >= 500) {
            return 'The upload service failed (HTTP ' + status + '). Your theme is still here: try again in a moment, or save it to this device and send the ZIP to the team.';
        }
        return 'Upload failed (HTTP ' + status + '). Try again, or save the theme to this device and send the ZIP to the team.';
    }

    function byId(id) {
        return document.getElementById(id);
    }

    function each(list, fn) {
        Array.prototype.forEach.call(list || [], fn);
    }

    function cloneJson(value) {
        return value == null ? value : JSON.parse(JSON.stringify(value));
    }

    function readPath(object, path) {
        var parts = String(path || '').split('.');
        var node = object;
        for (var i = 0; i < parts.length; i += 1) {
            if (!node || typeof node !== 'object') return undefined;
            node = node[parts[i]];
        }
        return node;
    }

    function writePath(object, path, value) {
        var parts = String(path || '').split('.');
        var node = object;
        for (var i = 0; i < parts.length - 1; i += 1) {
            var current = node[parts[i]];
            var nextIsIndex = /^\d+$/.test(String(parts[i + 1] || ''));
            if (!current || typeof current !== 'object') {
                /* Solar's wifi[] and battery[] are arrays. A generic writer that
                   always made objects produced "wifi": {"0": "..."}, which the
                   player cannot parse as a frame list. */
                current = nextIsIndex ? [] : {};
                node[parts[i]] = current;
            }
            node = current;
        }
        node[parts[parts.length - 1]] = value;
    }

    function deletePath(object, path) {
        var parts = String(path || '').split('.');
        var node = object;
        for (var i = 0; i < parts.length - 1; i += 1) {
            if (!node || typeof node !== 'object') return;
            node = node[parts[i]];
        }
        if (node && typeof node === 'object') delete node[parts[parts.length - 1]];
    }

    function safeStem(value) {
        var stem = String(value || '')
            .replace(/[\\/:*?"<>|]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 96);
        return stem || 'theme';
    }

    function fileName(path) {
        return String(path || '').replace(/\\/g, '/').split('/').filter(Boolean).pop() || '';
    }

    var el = {
        previewArea: byId('studio-preview-area'),
        preview: byId('studio-preview'),
        previewLoading: byId('studio-preview-loading'),
        loadingLabel: byId('studio-loading-label'),
        empty: byId('studio-empty'),
        emptyTitle: byId('studio-empty-title'),
        emptyText: byId('studio-empty-text'),
        emptyEyebrow: byId('studio-empty-eyebrow'),
        emptyActions: byId('studio-empty-actions'),
        emptyHint: byId('studio-empty-hint'),
        emptyZip: byId('studio-empty-zip'),
        emptyFolder: byId('studio-empty-folder'),
        title: byId('studio-title'),
        byline: byId('studio-byline'),
        sourceLabel: byId('studio-source-label'),
        sourceDetail: byId('studio-source-detail'),
        sourceChip: byId('studio-source-chip'),
        platformChip: byId('studio-platform-chip'),
        platformLabel: byId('studio-platform-label'),
        platformPop: byId('studio-platform-pop'),
        platformPopTitle: byId('studio-platform-pop-title'),
        platformPopBody: byId('studio-platform-pop-body'),
        platformCompatList: byId('studio-platform-list'),
        platformFocus: byId('studio-platform-focus'),
        sourceName: byId('studio-source-name'),
        sourceAuthor: byId('studio-source-author'),
        sourceDesc: byId('studio-source-desc'),
        cover: byId('studio-cover'),
        coverWrap: byId('studio-cover-wrap'),
        submitCover: byId('studio-submit-cover'),
        submitCoverWrap: byId('studio-submit-cover-wrap'),
        packageName: byId('studio-package-name'),
        packageSource: byId('studio-package-source'),
        themeFilter: byId('studio-theme-filter'),
        themeSelect: byId('studio-theme-select'),
        themeCount: byId('studio-theme-count'),
        palette: byId('studio-palette'),
        font: byId('studio-font'),
        screens: byId('studio-screens'),
        submitTitle: byId('studio-submit-title'),
        submitAuthor: byId('studio-submit-author'),
        submitDesc: byId('studio-submit-desc'),
        checklist: byId('studio-checklist'),
        submitBtn: byId('studio-submit-btn'),
        panelScroll: byId('studio-panel-scroll'),
        drop: byId('studio-drop'),
        toast: byId('studio-toast'),
        zipInput: byId('studio-zip-input'),
        folderInput: byId('studio-folder-input'),
        startEdit: byId('studio-start-edit'),
        editBack: byId('studio-edit-back'),
        editSubmit: byId('studio-edit-submit'),
        recovery: byId('studio-recovery'),
        recoveryText: byId('studio-recovery-text'),
        recoveryDiscard: byId('studio-recovery-discard'),
        recoveryDismiss: byId('studio-recovery-dismiss'),
        openZip: byId('studio-open-zip'),
        openZipBar: byId('studio-open-zip-bar'),
        openFolder: byId('studio-open-folder'),
        assetInput: byId('studio-asset-input'),
        assetList: byId('studio-asset-list'),
        assetEmpty: byId('studio-asset-empty'),
        assetCountAll: byId('studio-asset-count-all'),
        assetCountMissing: byId('studio-asset-count-missing'),
        assetCountChanged: byId('studio-asset-count-changed'),
        assetDetail: byId('studio-asset-detail'),
        assetSection: byId('studio-asset-section'),
        assetName: byId('studio-asset-name'),
        assetPath: byId('studio-asset-path'),
        assetStatus: byId('studio-asset-status'),
        assetPreview: byId('studio-asset-detail-preview'),
        assetReplace: byId('studio-asset-replace'),
        assetTheme: byId('studio-asset-theme'),
        assetSave: byId('studio-asset-save'),
        assetPaste: byId('studio-asset-paste'),
        assetBlank: byId('studio-asset-blank'),
        assetReset: byId('studio-asset-reset'),
        assetHint: byId('studio-asset-hint'),
        themePicker: byId('studio-theme-picker'),
        themePickerList: byId('studio-theme-picker-list'),
        themePickerQuery: byId('studio-theme-picker-query'),
        themePickerTitle: byId('studio-theme-picker-title'),
        themePickerText: byId('studio-theme-picker-text'),
        themePickerEmpty: byId('studio-theme-picker-empty'),
        themePickerClose: byId('studio-theme-picker-close'),
        colorEditor: byId('studio-color-editor'),
        maskEditor: byId('studio-mask-editor'),
        browseFont: byId('studio-browse-font'),
        resetAssets: byId('studio-reset-assets'),
        save: byId('studio-save'),
        tryDevice: byId('studio-try-device'),
        tryDeviceModal: byId('studio-try-device-modal'),
        tryDeviceX: byId('studio-try-device-x'),
        tryDeviceClose: byId('studio-try-device-close'),
        tryDeviceReminder: byId('studio-try-device-reminder'),
        tryDeviceSteps: byId('studio-try-device-steps'),
        tryDeviceFolderName: byId('studio-try-folder-name'),
        tryDeviceUnsupported: byId('studio-try-device-unsupported'),
        tryDeviceConnected: byId('studio-try-device-connected'),
        tryDeviceConnectedName: byId('studio-try-connected-name'),
        tryDeviceProgress: byId('studio-try-device-progress'),
        tryDeviceProgressLabel: byId('studio-try-progress-label'),
        tryDeviceProgressValue: byId('studio-try-progress-value'),
        tryDeviceProgressBar: byId('studio-try-progress-bar'),
        tryDeviceStatus: byId('studio-try-device-status'),
        trySelectFolder: byId('studio-try-select-folder'),
        tryCopyAgain: byId('studio-try-copy-again'),
        tryChangeFolder: byId('studio-try-change-folder'),
        trySaveFallback: byId('studio-try-save-fallback'),
        openTheme: byId('studio-open-theme'),
        saveProgress: byId('studio-save-progress'),
        saveProgressLabel: byId('studio-save-progress-label'),
        saveProgressValue: byId('studio-save-progress-value'),
        saveProgressBar: byId('studio-save-progress-bar'),
        submitForm: byId('studio-submit-form'),
        submitAuthorUrl: byId('studio-submit-author-url'),
        submitExternal: byId('studio-submit-external'),
        submitExternalWrap: byId('studio-submit-external-wrap'),
        submitExternalUrl: byId('studio-submit-external-url'),
        submitStatus: byId('studio-submit-status'),

        updateNotice: byId('studio-update-notice'),
        updateFolder: byId('studio-update-folder'),
        editAck: byId('studio-edit-ack'),
        submitDetails: byId('studio-submit-details'),
        identity: byId('studio-identity'),
        identityName: byId('studio-identity-name'),
        identityAuthor: byId('studio-identity-author'),
        identityOwnStep: byId('studio-identity-own'),
        identityChangeStep: byId('studio-identity-change'),
        identityResult: byId('studio-identity-result'),
        identityResultTitle: byId('studio-identity-result-title'),
        identityResultText: byId('studio-identity-result-text'),
        identityReset: byId('studio-identity-reset'),
        policyBanner: byId('studio-policy-banner'),
        authorOptions: byId('studio-author-options'),
        submitOpenZip: byId('studio-submit-open-zip'),
        submitOpenFolder: byId('studio-submit-open-folder'),
        swap: byId('studio-swap'),
        swapPanel: byId('studio-swap-panel'),
        unsaved: byId('studio-unsaved'),
        assetWarm: byId('studio-asset-warm'),
        assetWarmLabel: byId('studio-asset-warm-label'),
        assetWarmCount: byId('studio-asset-warm-count'),
        assetWarmBar: byId('studio-asset-warm-bar'),
        commandContext: byId('studio-command-context'),
        helpBtn: byId('studio-help-btn'),
        onboarding: byId('studio-onboarding'),
        onboardingTitle: byId('studio-onboarding-title'),
        onboardingLead: byId('studio-onboarding-lead'),
        onboardingTemplate: byId('studio-onboarding-template'),
        onboardingZip: byId('studio-onboarding-zip'),
        onboardingFolder: byId('studio-onboarding-folder'),
        onboardingUpload: byId('studio-onboarding-upload'),
        onboardingClose: byId('studio-onboarding-close'),
        onboardingX: byId('studio-onboarding-x'),
        onboardingSuppress: byId('studio-onboarding-suppress'),
        previewControls: byId('studio-preview-controls'),
        firmwareSelect: byId('studio-firmware-select'),
        firmwareSummary: byId('studio-firmware-summary'),
        firmwareState: byId('studio-firmware-state'),
        solarBars: byId('studio-solar-bars'),
        solarBarsControl: byId('studio-solar-bars-control'),
        identityMismatch: byId('studio-identity-mismatch'),
        mismatchAsNew: byId('studio-mismatch-as-new'),
        y2Toast: byId('studio-y2-toast'),
        y2ToastOpen: byId('studio-y2-toast-open'),
        y2ToastClose: byId('studio-y2-toast-close'),
        y2Modal: byId('studio-y2-fm-modal'),
        y2ModalX: byId('studio-y2-fm-x'),
        y2ModalClose: byId('studio-y2-fm-close'),
        y2ModalThemeName: byId('studio-y2-fm-theme-name'),
        y2ModalDropzone: byId('studio-y2-fm-dropzone'),
        y2ModalPreview: byId('studio-y2-fm-preview'),
        y2ModalStatus: byId('studio-y2-fm-status'),
        y2ModalReplace: byId('studio-y2-fm-replace'),
        y2ModalTheme: byId('studio-y2-fm-theme'),
        y2ModalPaste: byId('studio-y2-fm-paste'),
        y2ModalTemplate: byId('studio-y2-fm-template'),
        y2ModalSubmit: byId('studio-y2-fm-submit')
    };

    var state = {
        mode: 'preview',
        sourceType: null,
        folder: null,
        variant: '',
        /* The variation whose files are on screen. A brand-new variation has no
           folder yet, so it keeps reading the look it was copied from while the
           new name is what the save or submission writes. */
        variantSource: '',
        /* A variation the reader has named but the gallery does not have yet:
           it lives in this tab until the next save or submission creates it. */
        variantIsNew: false,
        /* Variations dropped from this edit, sent with the submission so the
           update lands without them. */
        removedVariants: [],
        /* The name an existing variation had before it was renamed in this tab;
           its folder leaves the package once the new name is written. */
        renamedFrom: '',
        themeRenamed: false,
        /* Looks drafted in this tab, keyed by lower-case variation name and
           kept when the reader switches variations: each holds its own config,
           its replaced files and the folder its artwork is read from. */
        variantDrafts: Object.create(null),
        variantDraftsFolder: '',
        meta: null,
        config: null,
        configBase: null,
        objectUrls: [],
        localMap: null,
        localFiles: [],
        localFileMap: Object.create(null),
        assets: [],
        assetById: Object.create(null),
        missingAssetPaths: Object.create(null),
        missingAssetValues: Object.create(null),
        selectedAssetId: null,
        /* Which status bar state the preview should show. Battery icons come in
           four levels, and charging has its own set. */
        statusState: {
            batteryLevel: 3,
            isCharging: false,
            playState: null,
            bluetoothState: null,
            headsetState: null,
            /* Solar draws a Wi-Fi status glyph by default; the status editor
               can hide it or choose weak/medium/strong. */
            wifiState: '2'
        },
        assetFilter: 'all',
        relatedAnchor: '',
        relatedIds: [],
        relatedTitle: '',
        relatedColors: [],
        assetOverrides: Object.create(null),
        openTrays: Object.create(null),
        assetUrls: [],
        galleryBlobCache: Object.create(null),
        pendingAssetId: null,
        gallery: [],
        /* Every catalogued theme, including opt-outs. `gallery` is the public
           list used by the picker; `galleryAll` exists so a URL deep link to
           an opted-out theme still opens it. */
        galleryAll: [],
        byFolder: Object.create(null),
        galleryConfigs: Object.create(null),
        previewOk: false,
        loading: false,
        formDirty: false,
        busy: false,
        baseCover: '',
        pendingPolicy: null,
        ownUpdate: false,
        identity: { listing: null, answer: '', changeDetails: '' },
        /* Why this edit session exists. The answer is collected when Edit is
           opened, so Submit never has to ask the same question again. */
        editIntent: '',
        editIntentOpen: false,
        dirty: false,
        hoverAssetId: null,
        assetDragY: 0,
        assetScrollTimer: null,
        colorPreviewTimer: null,
        swapOpen: false,
        compactExpanded: false,
        previewDeviceMode: 'both',
        /* Which launcher and release the Preview As picker names. "both" is
           the Y2 layout with the Y1 Bluetooth row, the default readers know. */
        previewTargetId: 'both',
        /* Which stock launcher each model's preview reproduces. Defaults to the
           newest release; the firmware picker changes one model at a time. */
        firmwareVersions: { y1: '3.1.2', y2: '3.2.8' },
        y2ToastDismissedFolder: '',
        tryDeviceHandle: null,
        tryOnDeviceCount: (function () {
            try {
                return Math.max(0, parseInt(window.sessionStorage.getItem('y1-studio-try-device-count') || '0', 10) || 0);
            } catch (e) {
                return 0;
            }
        })()
    };

    var filterTimer = null;
    var toastTimer = null;
    var saveProgressTimer = null;
    var dragDepth = 0;
    /* A drag that starts inside the page (preview artwork, a tray thumbnail) is
       never a theme folder or ZIP. It must not arm the drop target, and a drop
       of it must not be imported as a theme. */
    var internalDragActive = false;
    window.addEventListener(
        'dragstart',
        function () {
            internalDragActive = true;
        },
        true
    );
    ['dragend', 'drop'].forEach(function (type) {
        window.addEventListener(
            type,
            function () {
                window.setTimeout(function () {
                    internalDragActive = false;
                }, 0);
            },
            true
        );
    });

    function hasThemeFilePayload(event) {
        if (internalDragActive) return false;
        return hasFilePayload(event);
    }
    var bootModeRequest = null;
    var saveTarget = {
        kind: 'device',
        device: 'device',
        label: 'Save to device',
        openZipLabel: 'Open ZIP from device',
        saveAssetLabel: 'Save to device'
    };
    var saveTargetTimer = null;

    /* —— Save / open target wording —— */

    function detectSaveTarget(nav, screenLike) {
        nav = nav || {};
        screenLike = screenLike || {};
        var ua = String(nav.userAgent || '').toLowerCase();
        var uad = nav.userAgentData || {};
        var uadPlatform = String(uad.platform || '').toLowerCase();
        var touch = Math.max(Number(nav.maxTouchPoints || 0), Number(nav.msMaxTouchPoints || 0)) > 1;
        var width = Number(screenLike.width) || (typeof window !== 'undefined' ? window.innerWidth : 1024) || 1024;
        var height = Number(screenLike.height) || (typeof window !== 'undefined' ? window.innerHeight : 768) || 768;
        var minSide = Math.min(width, height);
        var maxSide = Math.max(width, height);

        function target(kind, deviceName) {
            return {
                kind: kind,
                device: deviceName,
                label: 'Save to ' + deviceName,
                openZipLabel: 'Open ZIP from ' + deviceName,
                saveAssetLabel: 'Save to ' + deviceName
            };
        }

        if (
            /smart-tv|smarttv|googletv|appletv|hbbtv|tizen|webos|netcast|viera|bravia|roku|firetv|aft[bsm]|crkey|playstation|xbox|nintendo/.test(ua) ||
            uadPlatform === 'tv'
        ) {
            return target('tv', 'TV');
        }
        if (/windows phone/.test(ua)) return target('phone', 'Phone');

        var isIPad =
            /ipad/.test(ua) ||
            (/iphone|ipad|ipod/.test(ua) && touch && /macintosh|mac os x/.test(ua)) ||
            (uadPlatform === 'macos' && touch);
        if (isIPad) return target('ipad', 'iPad');
        if (/iphone|ipod/.test(ua) || uadPlatform === 'ios') return target('iphone', 'iPhone');

        if (/android/.test(ua) || uadPlatform === 'android') {
            var androidMobile = /mobile/.test(ua) || uad.mobile === true;
            if (!androidMobile && (minSide >= 600 || maxSide >= 900)) {
                return target('android-tablet', 'Tablet');
            }
            return target('android-phone', 'Phone');
        }

        if (/cros/.test(ua) || uadPlatform === 'chrome os') return target('chromebook', 'Chromebook');
        if (/windows/.test(ua) || uadPlatform === 'windows') return target('pc', 'PC');
        if (/macintosh|mac os x/.test(ua) || uadPlatform === 'macos') return target('mac', 'Mac');
        if (/linux|x11/.test(ua) || uadPlatform === 'linux') return target('pc', 'PC');
        if (touch && minSide >= 600) return target('tablet', 'Tablet');
        if (touch || /mobile/.test(ua)) return target('phone', 'Phone');
        return target('device', 'device');
    }

    function refreshSaveTarget() {
        saveTarget = detectSaveTarget(navigator, typeof screen !== 'undefined' ? screen : null);
        if (el.save) {
            var label = el.save.querySelector('span');
            if (label && !state.busy) label.textContent = saveTarget.label;
            el.save.setAttribute('aria-label', saveTarget.label + ' as a ZIP');
            el.save.setAttribute('title', saveTarget.label + ' as a ZIP');
            el.save.setAttribute('data-save-target', saveTarget.kind);
        }
        if (el.openZipBar) {
            var openLabel = el.openZipBar.querySelector('span');
            if (openLabel) openLabel.textContent = saveTarget.openZipLabel;
            el.openZipBar.setAttribute('aria-label', saveTarget.openZipLabel);
            el.openZipBar.setAttribute('title', saveTarget.openZipLabel);
            el.openZipBar.setAttribute('data-open-target', saveTarget.kind);
        }
        if (el.openZip) {
            el.openZip.innerHTML = '<i class="fa-solid fa-file-zipper" aria-hidden="true"></i>' + saveTarget.openZipLabel;
            el.openZip.setAttribute('title', saveTarget.openZipLabel);
        }
        [el.emptyZip, el.submitOpenZip].forEach(function (btn) {
            if (!btn) return;
            btn.innerHTML = '<i class="fa-solid fa-file-zipper" aria-hidden="true"></i>' + saveTarget.openZipLabel;
            btn.setAttribute('title', saveTarget.openZipLabel);
        });
        if (el.onboardingZip) {
            var obZipSpan = el.onboardingZip.querySelector('span');
            if (obZipSpan) obZipSpan.textContent = saveTarget.openZipLabel;
            el.onboardingZip.setAttribute('title', saveTarget.openZipLabel);
        }
        if (el.assetSave) {
            var assetSaveSpan = el.assetSave.querySelector('span');
            if (assetSaveSpan) assetSaveSpan.textContent = saveTarget.saveAssetLabel;
            el.assetSave.setAttribute('title', saveTarget.saveAssetLabel + ' (blank slots export a transparent PNG at the recommended size)');
        }
        window.StudioSaveTarget = {
            current: {
                kind: saveTarget.kind,
                device: saveTarget.device,
                label: saveTarget.label,
                openZipLabel: saveTarget.openZipLabel,
                saveAssetLabel: saveTarget.saveAssetLabel
            },
            detect: detectSaveTarget
        };
    }

    function watchSaveTarget() {
        refreshSaveTarget();
        function queueRefresh() {
            if (saveTargetTimer) window.clearTimeout(saveTargetTimer);
            saveTargetTimer = window.setTimeout(refreshSaveTarget, 120);
        }
        window.addEventListener('resize', queueRefresh, { passive: true });
        window.addEventListener('orientationchange', queueRefresh);
        if (window.visualViewport) window.visualViewport.addEventListener('resize', queueRefresh, { passive: true });
    }

    /* —— Session recovery ————————————————————————————————————————
       A closed tab used to throw away an afternoon of replacements: the picked
       files only exist as object URLs, which die with the document. The open
       gallery theme, its edited config, every replacement blob, the selected
       asset and the listing fields are mirrored into IndexedDB shortly after
       each edit, expire after a week, and are put back when the Studio opens
       again. Local folders and ZIPs are not mirrored: their files cannot be
       re-read after a reload, so restoring "the theme" would only half work. */
    var RECOVERY_DB = 'innioasis-studio';
    var RECOVERY_STORE = 'recovery';
    var RECOVERY_TTL = 7 * 24 * 60 * 60 * 1000;
    /* The editor's view state is separate from the write-behind recovery
       record. Choosing an asset, a Preview As launcher or a screen is not an
       edit, but reloading the page must still come back to it. */
    var WORKSPACE_PREFIX = 'y1-studio-workspace:v1:';
    var PREVIEW_PREFS_KEY = 'y1-studio-preview-prefs:v1';
    var WORKSPACE_TTL = 7 * 24 * 60 * 60 * 1000;
    var workspaceTimer = null;
    var recoveryTimer = null;
    var recoveryDbPromise = null;
    /* Set when browser storage refuses to work, so the tab knows the edits are
       not safe anywhere but this document. */
    var recoveryBroken = false;

    function recoveryDb() {
        if (recoveryDbPromise) return recoveryDbPromise;
        recoveryDbPromise = new Promise(function (resolve, reject) {
            if (!window.indexedDB) {
                reject(new Error('IndexedDB unavailable'));
                return;
            }
            var request = window.indexedDB.open(RECOVERY_DB, 1);
            request.onupgradeneeded = function () {
                var db = request.result;
                if (!db.objectStoreNames.contains(RECOVERY_STORE)) db.createObjectStore(RECOVERY_STORE);
            };
            request.onsuccess = function () {
                resolve(request.result);
            };
            request.onerror = function () {
                reject(request.error || new Error('IndexedDB blocked'));
            };
        });
        /* Private windows and blocked storage reject here; recovery is a
           convenience, so it never blocks the Studio itself. */
        recoveryDbPromise.catch(function () {
            recoveryDbPromise = null;
            recoveryBroken = true;
        });
        return recoveryDbPromise;
    }

    function recoveryRequest(mode, run) {
        return recoveryDb().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx = db.transaction(RECOVERY_STORE, mode);
                var request = run(tx.objectStore(RECOVERY_STORE));
                request.onsuccess = function () {
                    resolve(request.result);
                };
                request.onerror = function () {
                    reject(request.error);
                };
                tx.onabort = function () {
                    reject(tx.error || new Error('Recovery transaction aborted'));
                };
            });
        });
    }

    function recoveryFormValues() {
        return {
            title: el.submitTitle ? el.submitTitle.value : '',
            author: el.submitAuthor ? el.submitAuthor.value : '',
            desc: el.submitDesc ? el.submitDesc.value : '',
            authorUrl: el.submitAuthorUrl ? el.submitAuthorUrl.value : '',
            external: !!(el.submitExternal && el.submitExternal.checked),
            externalUrl: el.submitExternalUrl ? el.submitExternalUrl.value : ''
        };
    }

    function recoverySnapshot() {
        if (state.sourceType !== 'gallery' || !state.folder || !state.config || !state.meta) return null;
        var overrides = [];
        Object.keys(state.assetOverrides || {}).forEach(function (key) {
            var entry = state.assetOverrides[key];
            if (!entry || entry.placeholder || !entry.blob) return;
            overrides.push({
                key: key,
                blob: entry.blob,
                name: entry.name || '',
                size: entry.size || entry.blob.size || 0,
                type: entry.type || entry.blob.type || ''
            });
        });
        return {
            version: 1,
            savedAt: Date.now(),
            folder: state.folder,
            mode: state.mode,
            variant: state.variant || '',
            variantSource: state.variantSource || '',
            variantIsNew: !!state.variantIsNew,
            renamedFrom: state.renamedFrom || '',
            drafts: variantDraftRecords(),
            config: cloneJson(state.config),
            meta: {
                name: state.meta.name || '',
                author: state.meta.author || '',
                authorUrl: state.meta.authorUrl || '',
                desc: state.meta.desc || '',
                externalDownloadUrl: state.meta.externalDownloadUrl || ''
            },
            form: recoveryFormValues(),
            overrides: overrides,
            selectedAssetId: state.selectedAssetId,
            openTrays: cloneJson(state.openTrays),
            assetFilter: state.assetFilter,
            compactExpanded: state.compactExpanded,
            dirty: !!state.dirty,
            formDirty: !!state.formDirty
        };
    }

    /* Typing and replacing both land here on every keystroke, so the write is
       debounced: a full snapshot carries image blobs and must not run per key. */
    function scheduleRecoverySave() {
        if (state.sourceType !== 'gallery' || !state.folder || !state.config) return;
        if (recoveryTimer) window.clearTimeout(recoveryTimer);
        recoveryTimer = window.setTimeout(function () {
            recoveryTimer = null;
            saveRecoveryNow();
        }, 600);
    }

    function saveRecoveryNow() {
        if (recoveryTimer) {
            window.clearTimeout(recoveryTimer);
            recoveryTimer = null;
        }
        var snapshot = recoverySnapshot();
        if (!snapshot) return Promise.resolve();
        /* One record per theme folder. A single shared key meant two Studio tabs
           on different themes overwrote each other, so returning restored the
           other tab's work. */
        return recoveryRequest('readwrite', function (store) {
            return store.put(snapshot, snapshot.folder);
        })
            .then(function () {
                recoveryBroken = false;
            })
            .catch(function () {
                recoveryBroken = true;
            });
    }

    function workspaceKey(folder, variant) {
        return WORKSPACE_PREFIX + String(folder || '') + '::' + String(variant || '').toLowerCase();
    }

    function workspaceStorage() {
        try {
            return window.sessionStorage;
        } catch (e) {
            return null;
        }
    }

    function readWorkspace(folder, variant) {
        var store = workspaceStorage();
        if (!store || !folder) return null;
        try {
            var raw = store.getItem(workspaceKey(folder, variant));
            if (!raw) return null;
            var record = JSON.parse(raw);
            if (!record || record.folder !== folder) return null;
            if (record.variant !== String(variant || '')) return null;
            if (record.savedAt && Date.now() - record.savedAt > WORKSPACE_TTL) {
                store.removeItem(workspaceKey(folder, variant));
                return null;
            }
            return record;
        } catch (e) {
            return null;
        }
    }

    function previewSnapshotForWorkspace() {
        var api = el.preview ? el.preview._y1TpApi : null;
        if (!api || typeof api.snapshotState !== 'function') return null;
        var snap = null;
        try {
            snap = api.snapshotState();
        } catch (e) {
            return null;
        }
        if (!snap) return null;
        var clean = cloneJson(snap);
        /* A dialog or a transient menu is not a place to come back to after a
           reload; the screen behind it is. */
        clean.dialogVisible = false;
        clean.dialogTitle = '';
        clean.dialogMessage = '';
        clean.dialogOptions = [];
        return clean;
    }

    function writeWorkspaceNow() {
        if (state.sourceType !== 'gallery' || !state.folder || !state.config || !state.previewOk) return;
        var store = workspaceStorage();
        if (!store) return;
        try {
            store.setItem(
                workspaceKey(state.folder, state.variant),
                JSON.stringify({
                    version: 1,
                    savedAt: Date.now(),
                    folder: state.folder,
                    variant: state.variant || '',
                    selectedAssetId: state.selectedAssetId || '',
                    editIntent: state.editIntent || '',
                    assetFilter: state.assetFilter || 'all',
                    openTrays: cloneJson(state.openTrays || {}),
                    assetListScrollTop: el.assetList ? el.assetList.scrollTop : null,
                    previewState: previewSnapshotForWorkspace()
                })
            );
        } catch (e) {}
    }

    function scheduleWorkspaceSave(delay) {
        if (state.sourceType !== 'gallery' || !state.folder || !state.config) return;
        if (workspaceTimer) window.clearTimeout(workspaceTimer);
        workspaceTimer = window.setTimeout(function () {
            workspaceTimer = null;
            writeWorkspaceNow();
        }, typeof delay === 'number' ? delay : 180);
    }

    function applyWorkspace(record) {
        if (!record) return;
        if (record.assetFilter === 'all' || record.assetFilter === 'missing' || record.assetFilter === 'changed') {
            state.assetFilter = record.assetFilter;
        }
        if (record.openTrays && typeof record.openTrays === 'object') {
            state.openTrays = cloneJson(record.openTrays);
        }
        /* Set before rebuildAssets so a path that still exists wins over the
           default first row; a stale path falls back there naturally. */
        if (record.selectedAssetId) state.selectedAssetId = String(record.selectedAssetId);
    }

    /* The intent answer changes what Submit does, so a reload after answering
       it must not ask again as though nothing was decided. This mirrors
       chooseEditIntent without toasting or marking the theme dirty. */
    function applyWorkspaceEditIntent(record) {
        var kind = record && record.editIntent;
        if (kind !== 'own' && kind !== 'starting' && kind !== 'innioasis') return;
        var listing = galleryListingForIntent();
        if (kind === 'own' && !listing) kind = 'starting';
        state.editIntent = kind;
        if (kind === 'own') {
            state.identity.answer = 'own';
            state.identity.changeDetails = 'no';
            state.ownUpdate = true;
            applyOwnDetails();
        } else {
            state.identity.answer = 'other';
            state.identity.changeDetails = '';
            state.ownUpdate = false;
            clearSubmitFields();
        }
        syncIdentity();
        updateUpdateNotice();
        syncEditIntent();
    }

    function restoreWorkspaceScroll(record) {
        if (!record || typeof record.assetListScrollTop !== 'number') return;
        window.requestAnimationFrame(function () {
            if (el.assetList) el.assetList.scrollTop = Math.max(0, record.assetListScrollTop);
        });
    }

    function readPreviewPrefs() {
        try {
            var raw = window.localStorage.getItem(PREVIEW_PREFS_KEY);
            if (!raw) return null;
            var prefs = JSON.parse(raw);
            if (!prefs || !prefs.savedAt || Date.now() - prefs.savedAt > WORKSPACE_TTL) return null;
            return prefs;
        } catch (e) {
            return null;
        }
    }

    function loadPreviewPrefs() {
        var prefs = readPreviewPrefs();
        if (!prefs) return;
        if (prefs.previewTargetId) state.previewTargetId = String(prefs.previewTargetId);
        if (prefs.previewDeviceMode === 'both' || prefs.previewDeviceMode === 'y1' || prefs.previewDeviceMode === 'y2') {
            state.previewDeviceMode = prefs.previewDeviceMode;
        }
        if (prefs.firmwareVersions && typeof prefs.firmwareVersions === 'object') {
            if (prefs.firmwareVersions.y1) state.firmwareVersions.y1 = String(prefs.firmwareVersions.y1);
            if (prefs.firmwareVersions.y2) state.firmwareVersions.y2 = String(prefs.firmwareVersions.y2);
        }
    }

    function savePreviewPrefs() {
        try {
            window.localStorage.setItem(
                PREVIEW_PREFS_KEY,
                JSON.stringify({
                    version: 1,
                    savedAt: Date.now(),
                    previewTargetId: state.previewTargetId,
                    previewDeviceMode: state.previewDeviceMode,
                    firmwareVersions: {
                        y1: state.firmwareVersions.y1,
                        y2: state.firmwareVersions.y2
                    }
                })
            );
        } catch (e) {}
    }

    /* The most recent unexpired session wins: that is the tab the reader left
       last. Expired records are dropped as they are found. */
    function readRecovery() {
        return recoveryRequest('readonly', function (store) {
            return store.getAll();
        })
            .then(function (records) {
                var list = Array.isArray(records) ? records : [];
                var best = null;
                list.forEach(function (record) {
                    if (!record || !record.folder || !record.savedAt) return;
                    if (Date.now() - record.savedAt > RECOVERY_TTL) {
                        clearRecovery(record.folder);
                        return;
                    }
                    if (!best || record.savedAt > best.savedAt) best = record;
                });
                return best;
            })
            .catch(function () {
                return null;
            });
    }

    function clearRecovery(folder) {
        if (recoveryTimer) {
            window.clearTimeout(recoveryTimer);
            recoveryTimer = null;
        }
        var key = folder || (state.sourceType === 'gallery' ? state.folder : '');
        return recoveryRequest('readwrite', function (store) {
            return key ? store.delete(key) : store.clear();
        }).catch(function () {});
    }

    /* Runs once the package's own config is in hand, so the saved config can be
       laid over the pristine base: the base keeps Reset honest, the saved copy
       keeps the work. */
    function applyRecovery(record) {
        if (!record || !state.config || !state.meta) return 0;
        if (record.config && typeof record.config === 'object') {
            state.config = cloneJson(record.config);
            applyBlankSlots(state.config);
        }
        var restored = 0;
        (record.overrides || []).forEach(function (item) {
            if (!item || !item.key || !item.blob) return;
            var previous = state.assetOverrides[item.key];
            if (previous && previous.url) revokeAssetUrl(previous.url);
            var url = URL.createObjectURL(item.blob);
            state.assetUrls.push(url);
            state.assetOverrides[item.key] = {
                blob: item.blob,
                url: url,
                name: item.name || fileName(item.key) || 'restored.png',
                size: item.size || item.blob.size || 0,
                type: item.type || item.blob.type || ''
            };
            restored += 1;
        });
        if (record.meta) {
            ['name', 'author', 'authorUrl', 'desc', 'externalDownloadUrl'].forEach(function (field) {
                if (typeof record.meta[field] === 'string') state.meta[field] = record.meta[field];
            });
        }
        /* Every look drafted in this tab travels with the session, so a reload
           comes back with all of them rather than only the one on screen. */
        if (record.drafts && typeof record.drafts === 'object') {
            state.variantDrafts = record.drafts;
        }
        var coverValue = state.config && state.config.themeCover;
        if (coverValue) state.meta.cover = resolveStoredAssetUrl(String(coverValue)) || state.baseCover;
        if (record.assetFilter === 'missing' || record.assetFilter === 'changed') state.assetFilter = record.assetFilter;
        if (record.openTrays && typeof record.openTrays === 'object') {
            state.openTrays = cloneJson(record.openTrays);
        }
        if (record.selectedAssetId) state.selectedAssetId = record.selectedAssetId;
        state.compactExpanded = record.compactExpanded === true;
        if (record.dirty) {
            state.dirty = true;
            if (el.unsaved) el.unsaved.hidden = false;
        }
        return restored;
    }

    /* The form is filled by fillSubmitForm after the assets are rebuilt, so its
       restored values have to be written after that, not inside applyRecovery. */
    function finishRecovery(record) {
        if (!record) return;
        var form = record.form || {};
        if (el.submitTitle && typeof form.title === 'string') el.submitTitle.value = form.title;
        if (el.submitAuthor && typeof form.author === 'string') el.submitAuthor.value = form.author;
        if (el.submitDesc && typeof form.desc === 'string') el.submitDesc.value = form.desc;
        if (el.submitAuthorUrl && typeof form.authorUrl === 'string') el.submitAuthorUrl.value = form.authorUrl;
        if (el.submitExternal) el.submitExternal.checked = !!form.external;
        if (el.submitExternalWrap) el.submitExternalWrap.hidden = !form.external;
        if (el.submitExternalUrl && typeof form.externalUrl === 'string') el.submitExternalUrl.value = form.externalUrl;
        if (record.formDirty) {
            state.formDirty = true;
            markDirty();
        }
        if (!bootModeRequest && (record.mode === 'edit' || record.mode === 'submit' || record.mode === 'preview')) {
            setMode(record.mode, true);
            /* The theme loaded in Preview and only now moves to the recovered
               pane, so the URL still said preview; a second reload would have
               obeyed it and dropped the user back on Preview. */
            syncUrl();
        }
        showRecoveryBanner(record);
        syncPolicy();
        updateChecklist();
        updateUpdateNotice();
    }

    function recoveryAgeLabel(savedAt) {
        var minutes = Math.max(1, Math.round((Date.now() - savedAt) / 60000));
        if (minutes < 60) return minutes + (minutes === 1 ? ' minute ago' : ' minutes ago');
        var hours = Math.round(minutes / 60);
        if (hours < 24) return hours + (hours === 1 ? ' hour ago' : ' hours ago');
        var days = Math.round(hours / 24);
        return days + (days === 1 ? ' day ago' : ' days ago');
    }

    function showRecoveryBanner(record) {
        if (!el.recovery || !el.recoveryText) return;
        var replaced = (record.overrides || []).length;
        var detail = replaced
            ? replaced + (replaced === 1 ? ' replaced file' : ' replaced files')
            : 'your last theme';
        el.recoveryText.textContent =
            'Restored ' + detail + ' as you left it ' + recoveryAgeLabel(record.savedAt || Date.now()) + '.';
        el.recovery.hidden = false;
    }

    function hideRecoveryBanner() {
        if (el.recovery) el.recovery.hidden = true;
    }

    /* Discarding reloads the package so the tray, the preview and the unsaved
       marker all go back to the untouched theme in one step. */
    function discardRecovery() {
        hideRecoveryBanner();
        clearRecovery();
        toast('Recovered session discarded.');
        if (state.sourceType === 'gallery' && state.folder) loadGalleryTheme(state.folder);
    }

    /* —— Asset thumbnails on their real surface ———————————————————
       The tray sits on a dark panel in dark mode, where a dark menu icon on a
       plain tile is invisible. Each thumbnail is therefore drawn on the surface
       the asset is drawn over in the player: home icons on the desktop
       wallpaper, file icons on a file-list row over the global wallpaper, and
       settings or dialog icons on a menu row. The theme's own files supply the
       backdrop, so the thumbnail follows the theme instead of guessing. */
    /* —— Files a theme references but does not ship ————————————————
       Cupertino's config points at a dialog option background, folder.png and
       music.png that the package does not contain. Every <img> or CSS
       background pointing at one logs a console 404 and leaves a broken
       thumbnail, so referenced files are checked with HEAD requests before
       anything draws them: a failed fetch is not a console error, a failed
       image load is. A slot whose file is gone is rewritten to the shared
       transparent placeholder, so the row survives with a Missing badge and a
       real backdrop, and nothing ever requests the missing file. */
    /* Probing at runtime cannot help: Chromium logs a console error for every
       404, including one from fetch or XHR, so a HEAD check trades an image 404
       for a fetch 404. The gaps are computed at build time instead
       (scripts/generate_missing_theme_assets.py) and served as one small JSON
       file, which means the Studio never requests a file that is not there. */
    var missingManifestPromise = null;

    function loadMissingManifest() {
        if (missingManifestPromise) return missingManifestPromise;
        /* The page sets <base href="/">, so the folder has to be part of the
           path or this resolves to /missing-theme-assets.json. */
        missingManifestPromise = fetch('studio-test/missing-theme-assets.json', { cache: 'no-cache' })
            .then(function (res) {
                return res.ok ? res.json() : {};
            })
            .catch(function () {
                return {};
            });
        return missingManifestPromise;
    }

    function missingMapForFolder(manifest, folder) {
        var map = Object.create(null);
        var entry = manifest && manifest[folder];
        (entry && Array.isArray(entry.files) ? entry.files : []).forEach(function (value) {
            map[String(value || '').trim().toLowerCase()] = true;
        });
        return map;
    }

    function markMissingConfigValues(config, missing) {
        state.missingAssetPaths = Object.create(null);
        state.missingAssetValues = Object.create(null);
        if (!missing || !Object.keys(missing).length) return;
        function visit(node, path) {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) {
                node.forEach(function (item, index) {
                    var childPath = path + '.' + index;
                    if (typeof item === 'string') {
                        if (missing[item.trim().toLowerCase()]) {
                            state.missingAssetPaths[childPath] = true;
                            state.missingAssetValues[childPath] = item;
                            node[index] = PLACEHOLDER_FILE;
                        }
                        return;
                    }
                    visit(item, childPath);
                });
                return;
            }
            Object.keys(node).forEach(function (key) {
                var value = node[key];
                var childPath = path ? path + '.' + key : key;
                if (typeof value === 'string') {
                    if (missing[value.trim().toLowerCase()]) {
                        state.missingAssetPaths[childPath] = true;
                        state.missingAssetValues[childPath] = value;
                        node[key] = PLACEHOLDER_FILE;
                    }
                    return;
                }
                visit(value, childPath);
            });
        }
        visit(config, '');
    }

    function configAssetUrl(path) {
        var value = readPath(state.config || {}, path);
        if (!value || typeof value !== 'string') return '';
        /* A slot the Studio backfilled with the shared transparent placeholder is
           not a background the theme defines, so the fallback chain keeps going. */
        if (isPlaceholderValue(value)) return '';
        return resolveStoredAssetUrl(value.trim());
    }

    /* The player paints exactly one of two wallpapers, chosen by screen: the home
       screen uses desktopWallpaper, every other screen (settings, file lists,
       menus, dialogs) uses globalWallpaper. Both fall back through the same chain
       the preview engine uses, so a theme that ships only one background still
       shows the right one. This follows config keys only: a filename proves
       nothing — settingConfig.wallpaper is the icon on the Wallpaper setting row,
       not a background, and treating it as one painted a 146px icon behind every
       settings asset. */
    var BACKDROP_CHAIN_HOME = ['desktopWallpaper', 'globalWallpaper', 'themeWallpaper', 'themeCover'];
    var BACKDROP_CHAIN_GLOBAL = ['globalWallpaper', 'desktopWallpaper', 'themeWallpaper', 'themeCover'];
    var BACKGROUND_PATHS = {
        desktopWallpaper: true,
        globalWallpaper: true,
        themeWallpaper: true,
        themeCover: true
    };

    function backdropChainFor(assetPath) {
        var path = String(assetPath || '');
        if (/^(homePageConfig\.|statusConfig\.|desktopMask$)/.test(path)) return BACKDROP_CHAIN_HOME;
        return BACKDROP_CHAIN_GLOBAL;
    }

    /* The first background the theme actually defines for that screen. The asset
       being thumbnailed is skipped: a wallpaper drawn on itself says nothing. */
    function firstBackdropUrl(chain, selfPath) {
        for (var i = 0; i < chain.length; i += 1) {
            if (chain[i] === selfPath) continue;
            var url = configAssetUrl(chain[i]);
            if (url) return url;
        }
        return '';
    }

    /* The row art an item is drawn over, again by config key. File entries sit on
       itemConfig rows; settings and menus on menuConfig rows; dialog options on
       their own row art. */
    function rowBackdropKeyFor(assetPath) {
        var path = String(assetPath || '');
        if (/^settingConfig\./.test(path)) return 'menuConfig.menuItemBackground';
        if (/^fileConfig\./.test(path)) return 'itemConfig.itemBackground';
        if (/^dialogConfig\./.test(path)) return 'dialogConfig.dialogOptionBackground';
        if (/^menuConfig\.|^itemConfig\./.test(path)) return 'menuConfig.menuItemBackground';
        return '';
    }

    function assetBackdrop(asset) {
        if (!asset || asset.kind !== 'image') return null;
        var path = String(asset.path || '');
        /* A background is its own context: thumbnail it on its own art, not on a
           duplicate of itself. */
        if (BACKGROUND_PATHS[path]) return null;
        var wallpaper = firstBackdropUrl(backdropChainFor(path), path);
        var rowKey = rowBackdropKeyFor(path);
        var strip = rowKey && rowKey !== path ? configAssetUrl(rowKey) : '';
        if (!wallpaper && !strip) return null;
        return { wallpaper: wallpaper, strip: strip };
    }

    function cssUrl(url) {
        return 'url("' + String(url || '').replace(/"/g, '%22').replace(/\s/g, '%20') + '")';
    }

    /* Where the asset sits on the screen decides which part of the wallpaper is
       behind it: status bar art hugs the top edge, home icons sit mid-screen, and
       list rows read best on the middle band. */
    function backdropPositionFor(assetPath) {
        if (/^statusConfig\./.test(String(assetPath || ''))) return 'center top';
        return 'center';
    }

    /* —— Thumbnails in context ——

       A home icon is drawn over the home mask, and the mask sits over the
       wallpaper. A thumbnail showing only the wallpaper misses both layers, so
       assets that share a screen with a mask get a small crop of the live
       screen instead: wallpaper, then the mask, then the art where it actually
       sits. The mask is drawn as an image, so its transparent areas let the
       wallpaper through exactly as they do on the player. */

    var THUMB_FALLBACK = { width: 72, height: 54 };

    /* On phones the edit layout hides the stage, so the canvas has no layout
       box and every live crop would fall back to the file. Show it offscreen
       for one layout pass, run the capture, then put the stage back exactly
       as it was. */
    function withPreviewVisible(run) {
        var preview = el.preview;
        var canvas = preview ? preview.querySelector('.y1-tp-canvas') : null;
        if (!canvas) return false;
        if (canvas.getBoundingClientRect().width > 0) return run();
        var stage = preview.closest('.studio-stage');
        if (!stage) return false;
        var prior = stage.getAttribute('style');
        stage.style.display = 'flex';
        stage.style.position = 'fixed';
        stage.style.left = '-10000px';
        stage.style.top = '0';
        stage.style.width = '900px';
        stage.style.maxHeight = 'none';
        stage.style.visibility = 'hidden';
        window.requestAnimationFrame(function () {
            window.requestAnimationFrame(function () {
                try {
                    run();
                } finally {
                    if (prior === null) stage.removeAttribute('style');
                    else stage.setAttribute('style', prior);
                }
            });
        });
        return false;
    }

    function livePreviewNode(assetPath, asset) {
        if (!el.preview || !assetPath) return null;
        var path = String(assetPath);
        var canvas = el.preview.querySelector('.y1-tp-canvas');
        if (!canvas) return null;
        if (path === 'itemConfig.itemSelectedBackground') {
            return canvas.querySelector('.y1-tp-row.is-selected') || canvas.querySelector('.y1-tp-row') || null;
        }
        if (path === 'itemConfig.itemBackground') {
            return canvas.querySelector('.y1-tp-row:not(.is-selected)') || canvas.querySelector('.y1-tp-row') || null;
        }
        if (path === 'desktopWallpaper' || path === 'globalWallpaper' || path === 'themeWallpaper') {
            return canvas.querySelector('.y1-tp-wallpaper') || null;
        }
        if (path === 'desktopMask' || path === 'settingConfig.settingMask') {
            return canvas.querySelector('.y1-tp-desktop-mask') || canvas.querySelector('.y1-tp-wallpaper') || null;
        }
        var escaped;
        try {
            escaped = path.replace(/["\\]/g, '\\$&');
        } catch (err) {
            return null;
        }
        /* Prefer the actual rendered <img> artwork (e.g. right-side Home/Settings icon,
           status icon, mask overlay) rather than the left-hand menu text row that shares
           the same data-theme-asset-path for hover highlighting. */
        var imgNode = canvas.querySelector('img[data-theme-asset-path="' + escaped + '"]');
        var artBox = canvas.querySelector('[data-theme-art-box="' + escaped + '"]');
        if (imgNode) {
            var imgRect = imgNode.getBoundingClientRect();
            /* Blank transparent.png placeholders are 1x1; frame their real artwork slot box instead. */
            if (artBox && ((asset && (asset.placeholder || asset.empty)) || (imgRect.width < 12 && imgRect.height < 12))) {
                return artBox;
            }
            if (imgRect.width >= 2 && imgRect.height >= 2) return imgNode;
        }
        if (artBox) {
            var boxRect = artBox.getBoundingClientRect();
            if (boxRect.width >= 2 && boxRect.height >= 2) return artBox;
        }
        return canvas.querySelector('[data-theme-asset-path="' + escaped + '"]') || null;
    }

    function thumbLayer(className) {
        var layer = document.createElement('span');
        layer.className = 'studio-thumb-layer' + (className ? ' ' + className : '');
        layer.setAttribute('aria-hidden', 'true');
        return layer;
    }

    /* Both small asset preview thumbnails and the large asset detail plate are
       windows onto the live preview: clone the mounted screen, zoom/crop around
       the complete asset with its surrounding screen context, and preserve exact
       relative positioning against the real screen edges. */
    function paintLiveCrop(node, asset, opts) {
        opts = opts || {};
        var canvas = el.preview ? el.preview.querySelector('.y1-tp-canvas') : null;
        if (!canvas || !asset || !node || !node.isConnected) return false;
        if (canvas.getBoundingClientRect().width < 1) {
            if (!opts.skipOffscreenRetry) {
                withPreviewVisible(function () {
                    paintLiveCrop(node, asset, { skipOffscreenRetry: true });
                });
            }
            return false;
        }
        var live = livePreviewNode(asset.path, asset);
        if (!live) return false;
        var rawHostBox = node.getBoundingClientRect();
        var hostW = rawHostBox.width;
        var hostH = rawHostBox.height;
        if (!hostW || !hostH) {
            if (node === el.assetPreview) {
                hostW = 360;
                hostH = 270;
            } else if (node.classList.contains('studio-mask-art')) {
                hostW = 64;
                hostH = 48;
            } else {
                hostW = 52;
                hostH = 39;
            }
        }
        var canvasBox = canvas.getBoundingClientRect();
        if (!canvasBox.width || !canvasBox.height) return false;
        /* The mounted canvas is laid out at its native 480x360 and then scaled
           to fit the stage. Clone it at layout size and fold that stage scale
           into the transform, or the clone's pixel-positioned children clip. */
        var layoutWidth = canvas.offsetWidth || 480;
        var layoutHeight = canvas.offsetHeight || 360;
        var stageScale = canvasBox.width / layoutWidth;
        var liveBox = live.getBoundingClientRect();
        var measured = liveBox.width >= 1 && liveBox.height >= 1;
        var rx;
        var ry;
        var rw;
        var rh;
        if (measured) {
            rx = Math.max(0, liveBox.left - canvasBox.left);
            ry = Math.max(0, liveBox.top - canvasBox.top);
            rw = Math.min(canvasBox.width - rx, liveBox.width);
            rh = Math.min(canvasBox.height - ry, liveBox.height);
        } else {
            /* A blanked slot points at the 1x1 transparent placeholder, so the
               device (and this preview) draws nothing where the art used to
               be: the <img> and its wrapper are 0x0. Frame the plate with the
               slot's last painted bounds instead of dropping to the raw
               wallpaper—the author still wants to see that spot in place, just
               without an icon in it. */
            var cachedCrop = cropGeometryByPath[asset.path];
            if (!cachedCrop) return false;
            rx = cachedCrop.rx * stageScale;
            ry = cachedCrop.ry * stageScale;
            rw = cachedCrop.rw * stageScale;
            rh = cachedCrop.rh * stageScale;
        }
        if (rw < 1 || rh < 1) return false;
        if (measured) {
            /* Stored in canvas layout units so the framing survives a resize or
               a remount that changes the stage scale. */
            cropGeometryByPath[asset.path] = {
                rx: rx / stageScale,
                ry: ry / stageScale,
                rw: rw / stageScale,
                rh: rh / stageScale
            };
        }

        var isWallpaperAsset =
            asset.path === 'desktopWallpaper' ||
            asset.path === 'globalWallpaper' ||
            asset.path === 'themeWallpaper';
        var isMaskAsset =
            asset.path === 'desktopMask' ||
            asset.path === 'settingConfig.settingMask';
        var isFullScreen =
            isMaskAsset ||
            isWallpaperAsset ||
            (rw >= canvasBox.width * 0.85 && rh >= canvasBox.height * 0.85);

        var isSmall = hostW < 120;
        var fitWholeScreen = Math.min(hostW / canvasBox.width, hostH / canvasBox.height);
        var zoom;
        var centreX;
        var centreY;

        if (isFullScreen) {
            /* Full-screen wallpapers & masks show the entire 4:3 screen cleanly
               without cropping away edges. */
            zoom = fitWholeScreen;
            centreX = canvasBox.width / 2;
            centreY = canvasBox.height / 2;
        } else {
            /* Zoomed/cropped in-context view: always fit 100% of the complete
               asset plus surrounding screen context, never clipping large icons
               or wide menu bars, while keeping tiny status glyphs legible with
               their neighbouring icons. */
            var padMult = isSmall ? 1.45 : 1.75;
            var minContextW = canvasBox.width * (isSmall ? 0.24 : 0.34);
            var minContextH = canvasBox.height * (isSmall ? 0.24 : 0.34);
            var windowWidth = Math.min(canvasBox.width, Math.max(rw * padMult, minContextW));
            var windowHeight = Math.min(canvasBox.height, Math.max(rh * padMult, minContextH));
            zoom = Math.min(hostW / windowWidth, hostH / windowHeight);
            /* Hard cap so the complete asset ALWAYS fits inside the viewport with margin. */
            var maxFitAsset = Math.min((hostW * 0.88) / rw, (hostH * 0.88) / rh);
            zoom = Math.min(zoom, maxFitAsset);
            var maxZoom = isSmall ? 2.6 : 5.0;
            zoom = Math.max(fitWholeScreen, Math.min(maxZoom, zoom));
            centreX = rx + rw / 2;
            centreY = ry + rh / 2;
        }
        if (!isFinite(zoom) || zoom <= 0) return false;

        var scaledW = canvasBox.width * zoom;
        var scaledH = canvasBox.height * zoom;
        var left = hostW / 2 - centreX * zoom;
        var top = hostH / 2 - centreY * zoom;

        /* Clamp to real screen boundaries when zoomed past host bounds so edge-anchored
           assets stay in their true relative screen position with zero dead void;
           center cleanly when the full 4:3 screen fits inside the host. */
        if (scaledW >= hostW) {
            left = Math.min(0, Math.max(hostW - scaledW, left));
        } else {
            left = (hostW - scaledW) / 2;
        }
        if (scaledH >= hostH) {
            top = Math.min(0, Math.max(hostH - scaledH, top));
        } else {
            top = (hostH - scaledH) / 2;
        }

        clearThumbLayers(node);
        var layer = thumbLayer('studio-live-crop');
        layer.classList.add('has-live-crop');
        layer.style.cssText =
            'position:absolute;left:' +
            left +
            'px;top:' +
            top +
            'px;width:' +
            layoutWidth +
            'px;height:' +
            layoutHeight +
            'px;transform:scale(' +
            zoom * stageScale +
            ');transform-origin:0 0;';

        var clone = canvas.cloneNode(true);
        clone.removeAttribute('id');
        Array.prototype.forEach.call(clone.querySelectorAll('[id]'), function (child) {
            child.removeAttribute('id');
        });
        Array.prototype.forEach.call(clone.querySelectorAll('[tabindex]'), function (child) {
            child.removeAttribute('tabindex');
        });
        if (isWallpaperAsset) {
            /* Previewing a wallpaper asset shows ONLY the wallpaper — no overlay
               mask, status bar, menu items, or icons covering it. */
            Array.prototype.forEach.call(Array.prototype.slice.call(clone.children), function (child) {
                if (!child.classList || !child.classList.contains('y1-tp-wallpaper')) {
                    child.remove();
                }
            });
            var wallClone = clone.querySelector('.y1-tp-wallpaper');
            if (wallClone) {
                var wallBlank =
                    asset.placeholder ||
                    asset.empty ||
                    asset.missingFile ||
                    asset.localMissing ||
                    isPlaceholderValue(asset.value);
                if (wallBlank) {
                    wallClone.style.backgroundImage = '';
                } else if (asset.url) {
                    wallClone.style.backgroundImage = 'url("' + String(asset.url).replace(/"/g, '%22') + '")';
                    wallClone.style.backgroundSize = 'cover';
                    wallClone.style.backgroundPosition = 'center';
                    wallClone.style.backgroundRepeat = 'no-repeat';
                }
            }
        } else if (isMaskAsset) {
            /* Previewing a mask asset shows the background wallpaper it sits over
               plus the mask itself, with menu rows, icons, and status bar removed
               so the author can clearly inspect what the mask covers and reveals. */
            Array.prototype.forEach.call(Array.prototype.slice.call(clone.children), function (child) {
                if (
                    !child.classList ||
                    (!child.classList.contains('y1-tp-wallpaper') &&
                        !child.classList.contains('y1-tp-desktop-mask'))
                ) {
                    child.remove();
                }
            });
        }
        clone.setAttribute('aria-hidden', 'true');
        clone.style.cssText =
            'position:absolute;left:0;top:0;width:' +
            layoutWidth +
            'px;height:' +
            layoutHeight +
            'px;margin:0;pointer-events:none;';
        layer.appendChild(clone);
        node.classList.add('has-live-crop');
        node.appendChild(layer);
        var pendingUrls = [];
        if (!isWallpaperAsset) {
            if (live.tagName === 'IMG' && (!live.complete || !live.naturalWidth) && (live.currentSrc || live.src)) {
                pendingUrls.push(live.currentSrc || live.src);
            }
            var imgSelector = isMaskAsset ? 'img.y1-tp-desktop-mask[src]' : 'img[src]';
            Array.prototype.forEach.call(canvas.querySelectorAll(imgSelector), function (canvasImg) {
                var src = canvasImg.currentSrc || canvasImg.getAttribute('src') || '';
                if (src && (!canvasImg.complete || !canvasImg.naturalWidth) && pendingUrls.indexOf(src) === -1) {
                    pendingUrls.push(src);
                }
            });
        }
        pendingUrls.forEach(function (src) {
            if (!src || thumbAwaitedUrls[src]) return;
            thumbAwaitedUrls[src] = 1;
            try {
                var probe = new Image();
                probe.onload = function () {
                    if (state.mode === 'edit') scheduleThumbRefresh(140);
                };
                probe.src = src;
            } catch (e) {}
        });
        if (!isFullScreen && node === el.assetPreview) {
            /* Mark the exact asset bounds on the large detail plate. */
            var target = thumbLayer('studio-live-crop-target');
            target.style.cssText =
                'position:absolute;left:' +
                (left + rx * zoom) +
                'px;top:' +
                (top + ry * zoom) +
                'px;width:' +
                rw * zoom +
                'px;height:' +
                rh * zoom +
                'px;border:2px solid var(--site-accent);border-radius:4px;box-shadow:0 1px 5px rgba(3, 6, 10, 0.35);';
            node.appendChild(target);
        }
        return true;
    }

    var thumbAwaitedUrls = Object.create(null);
    /* Last measured slot bounds per asset path, in 480x360 canvas units. */
    var cropGeometryByPath = Object.create(null);
    var isCapturingThumbs = false;

    function paintAssetCropWithReveal(node, asset) {
        if (!node || !asset || asset.kind === 'font') return false;
        var api = el.preview ? el.preview._y1TpApi : null;
        if (!api || typeof api.revealAsset !== 'function') {
            return paintLiveCrop(node, asset);
        }
        return withPreviewVisible(function () {
            var snap = typeof api.snapshotState === 'function' ? api.snapshotState() : null;
            var prevView = !snap && typeof api.currentView === 'function' ? api.currentView() : '';
            var moved = false;
            var prevCapturing = isCapturingThumbs;
            isCapturingThumbs = true;
            try {
                moved = api.revealAsset(asset.path, { silent: true }) !== false;
                if (!moved && !livePreviewNode(asset.path, asset)) return false;
                return paintLiveCrop(node, asset, { skipOffscreenRetry: true });
            } catch (e) {
                return false;
            } finally {
                if (moved) {
                    try {
                        if (snap && typeof api.restoreState === 'function') api.restoreState(snap);
                        else if (prevView && typeof api.showView === 'function') api.showView(prevView, { silent: true });
                    } catch (e) {}
                }
                isCapturingThumbs = prevCapturing;
            }
        });
    }

    var thumbRefreshTimer = null;
    function scheduleThumbRefresh(delay) {
        if (thumbRefreshTimer) window.clearTimeout(thumbRefreshTimer);
        thumbRefreshTimer = window.setTimeout(function () {
            thumbRefreshTimer = null;
            refreshThumbLayers();
        }, delay || 180);
    }

    function paintRowsInContainer(container, api) {
        if (!container || !api) return;
        Array.prototype.forEach.call(container.querySelectorAll('[data-asset-id]'), function (row) {
            var group = row.closest('details.studio-asset-group');
            if (group && !group.open) return;
            var asset = state.assetById[row.getAttribute('data-asset-id')];
            var thumb = row.querySelector('.studio-asset-thumb');
            if (!asset || !thumb || asset.kind === 'font') return;
            var revealed = typeof api.revealAsset === 'function' && api.revealAsset(asset.path, { silent: true }) !== false;
            if (revealed && paintLiveCrop(thumb, asset, { skipOffscreenRetry: true })) {
                return;
            }
            decorateAssetThumb(thumb, asset, { skipReveal: true });
        });
    }

    function refreshGroupThumbs(group) {
        if (!group || !group.open || state.mode !== 'edit') return;
        var api = el.preview ? el.preview._y1TpApi : null;
        var canvas = el.preview ? el.preview.querySelector('.y1-tp-canvas') : null;
        if (!canvas || !api) return;
        withPreviewVisible(function () {
            var snap = typeof api.snapshotState === 'function' ? api.snapshotState() : null;
            var prevView = !snap && typeof api.currentView === 'function' ? api.currentView() : '';
            var prevCapturing = isCapturingThumbs;
            isCapturingThumbs = true;
            try {
                paintRowsInContainer(group, api);
            } catch (e) {
            } finally {
                try {
                    if (snap && typeof api.restoreState === 'function') api.restoreState(snap);
                    else if (prevView && typeof api.showView === 'function') api.showView(prevView, { silent: true });
                } catch (e) {}
                isCapturingThumbs = prevCapturing;
            }
        });
    }

    /* Batch-capture real zoomed/cropped in-context previews for every visible
       row thumbnail, mask card, and the selected large detail plate in one
       atomic pass, restoring the simulator's exact view/selection afterward. */
    function refreshThumbLayers() {
        if (state.mode !== 'edit') return;
        var api = el.preview ? el.preview._y1TpApi : null;
        var canvas = el.preview ? el.preview.querySelector('.y1-tp-canvas') : null;
        if (!canvas || !api) {
            refreshMaskThumbs();
            if (state.selectedAssetId) updateAssetDetail();
            return;
        }
        withPreviewVisible(function () {
            var snap = typeof api.snapshotState === 'function' ? api.snapshotState() : null;
            var prevView = !snap && typeof api.currentView === 'function' ? api.currentView() : '';
            var prevCapturing = isCapturingThumbs;
            isCapturingThumbs = true;
            try {
                if (el.assetList) {
                    paintRowsInContainer(el.assetList, api);
                }
                if (el.maskEditor) {
                    Array.prototype.forEach.call(el.maskEditor.querySelectorAll('[data-mask-slot]'), function (card) {
                        var id = card.getAttribute('data-mask-slot');
                        var asset = state.assetById[id];
                        var art = card.querySelector('.studio-mask-art');
                        if (!asset || !art) return;
                        var screen = maskScreenFor(asset);
                        if (screen && typeof api.showView === 'function') {
                            api.showView(screen, { silent: true });
                            paintLiveCrop(art, asset, { skipOffscreenRetry: true });
                        }
                    });
                }
                if (state.selectedAssetId && el.assetPreview && el.assetDetail && !el.assetDetail.hidden) {
                    var selectedAsset = state.assetById[state.selectedAssetId];
                    if (selectedAsset && selectedAsset.kind !== 'font') {
                        var rev = typeof api.revealAsset === 'function' && api.revealAsset(selectedAsset.path, { silent: true }) !== false;
                        if (rev) {
                            paintLiveCrop(el.assetPreview, selectedAsset, { skipOffscreenRetry: true });
                        }
                    }
                }
            } catch (e) {
            } finally {
                try {
                    if (snap && typeof api.restoreState === 'function') api.restoreState(snap);
                    else if (prevView && typeof api.showView === 'function') api.showView(prevView, { silent: true });
                } catch (e) {}
                isCapturingThumbs = prevCapturing;
            }
        });
    }

    function maskScreenFor(asset) {
        if (!asset) return '';
        if (asset.path === 'desktopMask') return 'home';
        if (asset.path === 'settingConfig.settingMask') return 'settings';
        return '';
    }

    function paintMaskCardCrop(node, asset) {
        var api = el.preview ? el.preview._y1TpApi : null;
        var screen = maskScreenFor(asset);
        if (!api || !screen || typeof api.showView !== 'function') return false;
        return withPreviewVisible(function () {
            var snap = typeof api.snapshotState === 'function' ? api.snapshotState() : null;
            var current = !snap && typeof api.currentView === 'function' ? api.currentView() : '';
            var moved = false;
            var prevCapturing = isCapturingThumbs;
            isCapturingThumbs = true;
            try {
                if (current !== screen) {
                    moved = api.showView(screen, { silent: true }) !== false;
                }
                clearThumbLayers(node);
                node.classList.remove('has-live-crop');
                return paintLiveCrop(node, asset, { skipOffscreenRetry: true });
            } catch (e) {
                return false;
            } finally {
                if (moved) {
                    try {
                        if (snap && typeof api.restoreState === 'function') api.restoreState(snap);
                        else if (current && typeof api.showView === 'function') api.showView(current, { silent: true });
                    } catch (e) {}
                }
                isCapturingThumbs = prevCapturing;
            }
        });
    }

    function refreshMaskThumbs() {
        if (!el.maskEditor) return;
        Array.prototype.forEach.call(el.maskEditor.querySelectorAll('[data-mask-slot]'), function (card) {
            var id = card.getAttribute('data-mask-slot');
            var asset = state.assetById[id];
            var art = card.querySelector('.studio-mask-art');
            if (!asset || !art) return;
            paintMaskCardCrop(art, asset);
        });
    }

    function clearThumbLayers(node) {
        Array.prototype.forEach.call(node.querySelectorAll('.studio-thumb-layer'), function (layer) {
            layer.remove();
        });
        node.classList.remove('has-layers');
    }

    /* A font slot previews the face it ships, not a generic icon: "Aa" is short
       enough to read at tray size and different enough between typefaces to
       choose by eye, which is the whole point of the thumbnail. */
    function paintFontThumb(node, asset) {
        if (node === el.assetPreview) {
            var plate = document.createElement('span');
            plate.className = 'studio-font-preview';
            var glyph = document.createElement('span');
            glyph.className = 'studio-font-preview-glyph';
            glyph.textContent = 'Aa';
            var line = document.createElement('span');
            line.className = 'studio-font-preview-line';
            line.textContent = asset.value ? fileName(asset.value) : 'Theme font';
            line.title = asset.value || 'Theme font';
            plate.appendChild(glyph);
            plate.appendChild(line);
            node.appendChild(plate);
            paintFontSample(glyph, asset.url);
            paintFontSample(line, asset.url);
            return;
        }
        var sample = document.createElement('span');
        sample.className = 'studio-font-thumb-sample';
        sample.textContent = 'Aa';
        sample.setAttribute('aria-hidden', 'true');
        node.appendChild(sample);
        paintFontSample(sample, asset.url);
    }

    function decorateAssetThumb(node, asset, opts) {
        if (!node) return;
        opts = opts || {};
        var existing = node.querySelector('.studio-thumb-strip');
        if (existing) existing.parentNode.removeChild(existing);
        node.classList.remove('has-backdrop');
        node.classList.remove('has-live-crop');
        node.style.backgroundImage = '';
        clearThumbLayers(node);
        if (asset && asset.kind === 'font') {
            paintFontThumb(node, asset);
            return;
        }
        if (!opts.skipReveal && paintAssetCropWithReveal(node, asset)) return;
        if (paintLiveCrop(node, asset, { skipOffscreenRetry: true })) return;
        var backdrop = assetBackdrop(asset);
        if (!backdrop) return;
        node.classList.add('has-backdrop');
        if (backdrop.wallpaper) {
            node.style.backgroundImage = cssUrl(backdrop.wallpaper);
            node.style.backgroundPosition = backdropPositionFor(asset.path);
        }
        if (backdrop.strip) {
            var strip = document.createElement('span');
            strip.className = 'studio-thumb-strip';
            strip.setAttribute('aria-hidden', 'true');
            strip.style.backgroundImage = cssUrl(backdrop.strip);
            node.appendChild(strip);
        }
    }

    /* —— Boot and navigation —— */

    /* themes.json decides whether a package is an update to an existing listing
       or a new theme. The submit path waits for this so a slow catalog can
       never make an update look new and become eligible for auto-merge. */
    var galleryIndexReady = null;

    function openPendingDropHandoff() {
        if (!window.Y1StudioDropHandoff || typeof window.Y1StudioDropHandoff.consumePending !== 'function') {
            return Promise.resolve(false);
        }
        return window.Y1StudioDropHandoff.consumePending().then(function (record) {
            if (!record) return false;
            try {
                var cleanParams = new URLSearchParams(location.search);
                if (cleanParams.has('handoff')) {
                    cleanParams.delete('handoff');
                    var qs = cleanParams.toString();
                    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
                }
            } catch (_) {}
            if (record.kind === 'zip' && record.blob) {
                var zipFile =
                    typeof File === 'function'
                        ? new File([record.blob], record.name || 'theme.zip', { type: 'application/zip' })
                        : record.blob;
                importZip(zipFile);
                return true;
            }
            if (record.kind === 'entries' && Array.isArray(record.entries) && record.entries.length) {
                openLocalEntries(record.entries, record.label || 'Dropped theme');
                return true;
            }
            return false;
        });
    }

    var GITHUB_RAW_GALLERY_BASE = 'https://raw.githubusercontent.com/y1-community/InnioasisY1Themes/main/';

    function encodeQueryValue(value) {
        return encodeURIComponent(String(value || '')).replace(/[!'()*]/g, function (c) {
            return '%' + c.charCodeAt(0).toString(16).toUpperCase();
        });
    }

    function resolveRequestedFolder(raw, listOverride, byFolderOverride) {
        var clean = String(raw || '')
            .replace(/^\.\/+/, '')
            .replace(/\/+$/, '')
            .trim();
        if (!clean) return '';
        if (/%[0-9a-f]{2}/i.test(clean)) {
            try {
                var decoded = decodeURIComponent(clean).trim();
                if (decoded) clean = decoded;
            } catch (_) {}
        }
        var byFolder = byFolderOverride || state.byFolder;
        var list = listOverride || state.gallery;
        if (byFolder && byFolder[clean]) return clean;
        var low = clean.toLowerCase();
        var normSpace = low.replace(/[\s_-]+/g, ' ').trim();
        var normAlnum = low.replace(/[^a-z0-9]+/g, ' ').trim();
        var exactLow = '';
        var spaceMatch = '';
        var alnumMatch = '';
        for (var i = 0; i < list.length; i += 1) {
            var item = list[i];
            if (!item || !item.folder) continue;
            var fl = String(item.folder).toLowerCase();
            if (fl === low) {
                exactLow = item.folder;
                break;
            }
            var itemNameLow = String(item.name || '').toLowerCase();
            if (
                !spaceMatch &&
                (fl.replace(/[\s_-]+/g, ' ').trim() === normSpace ||
                    itemNameLow === low ||
                    itemNameLow.replace(/[\s_-]+/g, ' ').trim() === normSpace)
            ) {
                spaceMatch = item.folder;
            }
            if (
                !alnumMatch &&
                normAlnum &&
                (fl.replace(/[^a-z0-9]+/g, ' ').trim() === normAlnum ||
                    itemNameLow.replace(/[^a-z0-9]+/g, ' ').trim() === normAlnum)
            ) {
                alnumMatch = item.folder;
            }
        }
        return exactLow || spaceMatch || alnumMatch || clean;
    }

    var ONBOARDING_STORAGE_KEY = 'y1_studio_onboarding_dismissed';

    function isOnboardingDismissed() {
        try {
            return window.localStorage && window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
        } catch (e) {
            return false;
        }
    }

    function openOnboarding(context) {
        if (!el.onboarding) return;
        var fromUpload = context === 'upload';
        if (el.onboardingTitle) {
            el.onboardingTitle.textContent = fromUpload
                ? 'Edit or upload a theme in Theme Studio'
                : 'Welcome to Innioasis Theme Studio';
        }
        if (el.onboardingLead) {
            el.onboardingLead.textContent = fromUpload
                ? 'Pick an existing gallery theme to use as a template, or drag and drop / browse a local folder or ZIP to edit in Studio and upload it to the gallery.'
                : 'Design, remix, preview, and publish custom themes for your Innioasis Y1 or Y2 right in your browser — no desktop software required.';
            if (window.matchMedia && window.matchMedia('(max-width: 760px)').matches) {
                el.onboardingLead.textContent +=
                    ' On a phone or square screen, Edit keeps a live player preview above your tools. The ☰ More menu holds theme switching, USB install and help.';
            }
        }
        if (el.onboardingSuppress) {
            el.onboardingSuppress.checked = isOnboardingDismissed();
        }
        el.onboarding.hidden = false;
        window.setTimeout(function () {
            if (el.onboardingTemplate) el.onboardingTemplate.focus({ preventScroll: true });
        }, 40);
    }

    function closeOnboarding() {
        if (!el.onboarding || el.onboarding.hidden) return;
        if (el.onboardingSuppress) {
            try {
                if (el.onboardingSuppress.checked) window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
                else window.localStorage.removeItem(ONBOARDING_STORAGE_KEY);
            } catch (e) {}
        }
        el.onboarding.hidden = true;
        try {
            var p = new URLSearchParams(location.search);
            if (p.has('welcome')) {
                p.delete('welcome');
                var q = p.toString();
                history.replaceState(null, '', location.pathname + (q ? '?' + q : ''));
            }
        } catch (e) {}
    }

    function bindOnboardingEvents() {
        if (el.helpBtn) {
            el.helpBtn.addEventListener('click', function () {
                openOnboarding('manual');
            });
        }
        if (!el.onboarding) return;
        if (el.onboardingClose) el.onboardingClose.addEventListener('click', closeOnboarding);
        if (el.onboardingX) el.onboardingX.addEventListener('click', closeOnboarding);
        el.onboarding.addEventListener('click', function (event) {
            if (event.target === el.onboarding) closeOnboarding();
        });
        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && el.onboarding && !el.onboarding.hidden) {
                closeOnboarding();
            }
        });
        if (el.onboardingTemplate) {
            el.onboardingTemplate.addEventListener('click', function () {
                closeOnboarding();
                state.swapOpen = true;
                if (el.swapPanel) el.swapPanel.hidden = false;
                if (window.matchMedia('(max-width: 760px)').matches) {
                    document.body.classList.add('studio-chooser');
                    if (el.openTheme) el.openTheme.setAttribute('aria-expanded', 'true');
                }
                setMode('preview');
                window.setTimeout(function () {
                    if (el.themeFilter) el.themeFilter.focus({ preventScroll: true });
                }, 60);
            });
        }
        if (el.onboardingZip) {
            el.onboardingZip.addEventListener('click', function () {
                closeOnboarding();
                el.zipInput.click();
            });
        }
        if (el.onboardingFolder) {
            el.onboardingFolder.addEventListener('click', function () {
                closeOnboarding();
                el.folderInput.click();
            });
        }
        if (el.onboardingUpload) {
            el.onboardingUpload.addEventListener('click', function () {
                closeOnboarding();
                setMode('submit');
            });
        }
    }

    /* —— Instant tooltips ——
       A native title waits about a second and lands where the browser likes,
       which is no help when the question is "what am I about to edit?". On a
       mouse only (hover means nothing on touch) the hint appears at once; touch
       keeps the browser's own behaviour. */
    var tipEl = null;

    function initInstantTips() {
        if (tipEl) return;
        tipEl = document.createElement('div');
        tipEl.className = 'studio-tip';
        tipEl.setAttribute('role', 'tooltip');
        tipEl.hidden = true;
        document.body.appendChild(tipEl);
        var current = null;
        var lastPoint = null;

        function hide() {
            if (current && current.getAttribute('data-tip-from-title') === '1') {
                var text = current.getAttribute('data-tip');
                if (text) current.setAttribute('title', text);
                current.removeAttribute('data-tip');
                current.removeAttribute('data-tip-from-title');
            }
            current = null;
            tipEl.hidden = true;
        }

        function place(target) {
            if (!target) return;
            var box = target.getBoundingClientRect();
            var width = tipEl.offsetWidth;
            var height = tipEl.offsetHeight;
            var left;
            var top;
            /* The preview paints one title for the whole canvas, so its box is
               the player, not the element under the pointer. Put that tip at
               the pointer instead of over the top edge of the device. */
            var onCanvas = target.classList && target.classList.contains('y1-tp-canvas');
            if (onCanvas && lastPoint) {
                left = lastPoint.x + 16;
                top = lastPoint.y + 18;
                if (left + width > window.innerWidth - 6) left = lastPoint.x - width - 16;
                if (top + height > window.innerHeight - 6) top = lastPoint.y - height - 16;
            } else {
                left = box.left;
                top = box.top - height - 7;
                if (top < 6) top = box.bottom + 7;
            }
            left = Math.max(6, Math.min(window.innerWidth - width - 6, left));
            top = Math.max(6, Math.min(window.innerHeight - height - 6, top));
            tipEl.style.left = Math.round(left) + 'px';
            tipEl.style.top = Math.round(top) + 'px';
        }

        function show(target) {
            var text = target.getAttribute('title') || target.getAttribute('data-tip');
            if (!text) return;
            if (target.hasAttribute('title')) {
                target.setAttribute('data-tip', text);
                target.setAttribute('data-tip-from-title', '1');
                target.removeAttribute('title');
            }
            current = target;
            tipEl.textContent = text;
            tipEl.hidden = false;
            place(target);
        }

        /* A preview hover rewrites the canvas title in place without a new
           pointerover, so re-read it: otherwise the tip keeps naming the
           element the pointer left while another one is under it. */
        function refresh() {
            if (!current) return;
            var text = current.getAttribute('title') || current.getAttribute('data-tip') || '';
            if (!text) {
                hide();
                return;
            }
            if (current.getAttribute('data-tip') !== text) current.setAttribute('data-tip', text);
            tipEl.textContent = text;
            tipEl.hidden = false;
            place(current);
        }

        document.addEventListener(
            'pointerover',
            function (event) {
                if (event.pointerType && event.pointerType !== 'mouse') return;
                var target = event.target;
                if (!target || target.nodeType !== 1 || !target.closest) return;
                var host = target.closest('[title], [data-tip]');
                if (!host || host === current) return;
                hide();
                show(host);
            },
            true
        );
        document.addEventListener(
            'pointerout',
            function (event) {
                if (!current) return;
                var to = event.relatedTarget;
                if (to && current.contains(to)) return;
                hide();
            },
            true
        );
        document.addEventListener(
            'pointermove',
            function (event) {
                if (event.pointerType && event.pointerType !== 'mouse') return;
                lastPoint = { x: event.clientX, y: event.clientY };
                var canvas = document.querySelector('.y1-tp-canvas');
                var overCanvas = canvas && canvas.contains(event.target);
                if (!current) {
                    if (overCanvas) show(canvas);
                    return;
                }
                refresh();
            },
            true
        );
        /* Selecting an element opens its own toolbar, which names it already:
           drop the hover tip so one hint, not two, is on screen. */
        document.addEventListener('studio-preview-toolbar-shown', function () {
            if (current && current.classList && current.classList.contains('y1-tp-canvas')) hide();
            var canvas = document.querySelector('.y1-tp-canvas');
            if (canvas) {
                canvas.removeAttribute('title');
                canvas.removeAttribute('data-tip');
            }
        });
        document.addEventListener('studio-canvas-tip-updated', function (ev) {
            var canvas = document.querySelector('.y1-tp-canvas');
            if (!canvas) return;
            var text = ev && ev.detail && typeof ev.detail.text === 'string' ? ev.detail.text : '';
            if (!text) {
                if (current === canvas) hide();
                return;
            }
            if (ev.detail && isFinite(ev.detail.x) && isFinite(ev.detail.y)) {
                lastPoint = { x: ev.detail.x, y: ev.detail.y };
            }
            canvas.removeAttribute('title');
            canvas.setAttribute('data-tip', text);
            current = canvas;
            tipEl.textContent = text;
            tipEl.hidden = false;
            place(canvas);
        });
        document.addEventListener('scroll', hide, true);
        window.addEventListener('blur', hide);
    }

    /* The simulator paints rows, icons and the wallpaper as their images
       decode, so an outline applied at mount time can land on a node that is
       replaced a moment later. Watch the preview and re-apply the selection
       outline whenever new nodes appear, so the edited element stays outlined
       after a file swap instead of quietly losing focus. */
    var previewHighlightObserver = null;

    function watchPreviewHighlight() {
        if (previewHighlightObserver || !el.preview || typeof MutationObserver === 'undefined') return;
        previewHighlightObserver = new MutationObserver(function (records) {
            var id = state.selectedAssetId;
            if (!id) return;
            var touched = records.some(function (record) {
                return record.addedNodes && record.addedNodes.length;
            });
            if (!touched) return;
            var nodes = previewAssetNodes(id);
            if (!nodes.length) return;
            var missing = nodes.some(function (node) {
                return !node.classList.contains('is-studio-linked');
            });
            if (!missing) return;
            each(nodes, function (node) {
                node.classList.add('is-studio-linked');
            });
        });
        previewHighlightObserver.observe(el.preview, { childList: true, subtree: true });
    }

    function boot() {
        loadPreviewPrefs();
        initInstantTips();
        watchPreviewHighlight();
        bindEvents();
        bindOnboardingEvents();
        setupManage();
        watchSaveTarget();
        setupPwa();
        var params = new URLSearchParams(location.search);
        var requestedMode = params.get('mode');
        var requestedPanel = String(params.get('panel') || '').trim();
        var requestedFolder = params.get('folder') || params.get('theme') || '';
        var requestedVariant = String(params.get('variant') || '').trim();
        var requestedWelcome = String(params.get('welcome') || '').trim().toLowerCase();
        var handoffDrop = params.get('handoff') === 'drop';
        if (requestedMode === 'edit' || requestedMode === 'submit') {
            /* The theme is fetched after boot, so Edit and Submit cannot be
               activated yet. Remember the deep link and apply it once the
               config and its assets are in place. */
            bootModeRequest = { mode: requestedMode, folder: requestedFolder, panel: requestedPanel };
        }
        setMode('preview', true);
        if (requestedWelcome === 'upload' || requestedWelcome === '1' || requestedWelcome === 'true') {
            openOnboarding(requestedWelcome === 'upload' ? 'upload' : 'first');
        } else if (!requestedFolder && !handoffDrop && !requestedMode && !isOnboardingDismissed()) {
            openOnboarding('first');
        }

        var authorPolicyReady =
            window.ThemeAuthorPolicy && typeof window.ThemeAuthorPolicy.ready === 'function'
                ? window.ThemeAuthorPolicy.ready().catch(function () {})
                : Promise.resolve();
        galleryIndexReady = authorPolicyReady
            .then(function () {
                return loadGalleryIndex(false);
            })
            .then(function () {
            var handoffPromise = handoffDrop ? openPendingDropHandoff() : Promise.resolve(false);
            return handoffPromise.then(function (handledDrop) {
                if (handledDrop) return;
                /* If the URL asks for a specific theme that isn't in the
                   edge-cached themes.json yet (e.g. freshly merged PR), retry
                   once with a cache-busting query string before resolving. */
                var refreshIndexPromise =
                    requestedFolder && !state.byFolder[resolveRequestedFolder(requestedFolder)]
                        ? loadGalleryIndex(true)
                        : Promise.resolve();
                return refreshIndexPromise.then(function () {
                    return readRecovery().then(function (record) {
                        var requested = resolveRequestedFolder(requestedFolder);
                        if (requested) {
                            if (bootModeRequest && bootModeRequest.folder) bootModeRequest.folder = requested;
                            /* A draft is named in the URL under its new name but
                               reads the folder it was drafted over. */
                            var requestedDraft =
                                requestedVariant && record && record.folder === requested && record.drafts
                                    ? record.drafts[variantDraftKey(requestedVariant)] || null
                                    : null;
                            loadGalleryTheme(
                                requested,
                                requestedDraft ||
                                    (!requestedVariant && record && record.folder === requested ? record : null),
                                requestedDraft ? requestedDraft.variantSource || '' : requestedVariant
                            );
                            return;
                        }
                        /* Nothing in the URL: a tab closed mid-edit comes back to the same
                           theme with its replacements still applied. */
                        if (record && state.byFolder[record.folder]) {
                            loadGalleryTheme(record.folder, record, record.variantSource || '');
                            return;
                        }
                        /* A plain first visit opens the reference theme instead of a
                           holding screen. If it is missing from this checkout, the
                           first listed theme does the same job. */
                        var fallbackFolder = state.byFolder[DEFAULT_THEME]
                            ? DEFAULT_THEME
                            : state.gallery[0] && state.gallery[0].folder;
                        if (fallbackFolder) {
                            loadGalleryTheme(fallbackFolder, null);
                            return;
                        }
                        bootModeRequest = null;
                        updateChrome();
                        setLoading(false);
                        showEmpty(
                            state.gallery.length ? 'Pick a theme, or bring your own' : 'Open your own theme package',
                            state.gallery.length
                                ? 'No theme is open yet. Choose one from the gallery, upload your own theme folder or ZIP, or pick a gallery theme from the list in the sidebar.'
                                : 'The gallery list is unavailable, so start from a theme folder or ZIP on this device.',
                            'start'
                        );
                    });
                });
            });
        });
        if (window.ThemeAuthorPolicy && typeof window.ThemeAuthorPolicy.ready === 'function') {
            authorPolicyReady.then(syncPolicy).catch(function () {});
        }
    }

    function applyGalleryIndex(data) {
        state.galleryAll = data && Array.isArray(data.themes) ? data.themes.filter(function (t) {
            return t && t.folder;
        }) : [];
        state.byFolder = Object.create(null);
        state.galleryAll.forEach(function (theme) {
            state.byFolder[theme.folder] = theme;
        });
        /* Opted-out authors and folders are not offered for previewing or for
           asset reuse. They stay in byFolder so an explicit folder URL (or a
           local ZIP) can still open the package, which is the documented
           archival exception. */
        state.gallery = state.galleryAll.filter(function (theme) {
            if (!window.ThemeAuthorPolicy || typeof window.ThemeAuthorPolicy.isPubliclyListed !== 'function') return true;
            return window.ThemeAuthorPolicy.isPubliclyListed({ theme: theme });
        });
        populateThemeSelect('');
    }

    function loadGalleryIndex(bustCache) {
        var url = bustCache ? '../themes.json?v=' + Date.now() : '../themes.json';
        return fetch(url, { cache: bustCache ? 'no-store' : 'no-cache' })
            .then(function (res) {
                if (!res.ok) throw new Error('themes.json (' + res.status + ')');
                return res.json();
            })
            .then(function (data) {
                applyGalleryIndex(data);
            })
            .catch(function (err) {
                if (bustCache && state.gallery.length) return;
                console.warn('Studio: gallery index unavailable', err);
                state.gallery = [];
                state.byFolder = Object.create(null);
                populateThemeSelect('');
                el.themeCount.textContent = 'Gallery index unavailable';
            });
    }

    var submitScrollTimer = null;

    function clearSubmitScrollTimer() {
        if (submitScrollTimer) {
            window.clearTimeout(submitScrollTimer);
            submitScrollTimer = null;
        }
    }

    /* Keep the top of the Submit pane — especially the "Is this your theme?"
       question when shown — squarely in view instead of scrolling past it to
       the form fields below. */
    function scrollSubmitPaneIntoView() {
        if (state.mode !== 'submit') return;
        if (el.panelScroll) el.panelScroll.scrollTop = 0;
        var pane = document.getElementById('pane-submit');
        if (!pane || pane.hidden) return;
        var identityVisible = !!(el.identity && !el.identity.hidden);
        var focusTarget = identityVisible ? el.identity : pane;
        /* Compact mobile layout (<=760px) scrolls inside el.panelScroll, which
           is already reset to 0 above. Only focus the title input if the
           identity question is not waiting for an answer. */
        if (window.matchMedia('(max-width: 760px)').matches) {
            if (!identityVisible && el.submitDetails && !el.submitDetails.hidden && el.submitTitle) {
                el.submitTitle.focus({ preventScroll: true });
            }
            return;
        }
        var bar = document.querySelector('.studio-commandbar');
        var barRect = bar ? bar.getBoundingClientRect() : null;
        var barBottom = barRect ? Math.max(0, barRect.bottom) : 72;
        var barHeight = barRect ? Math.ceil(barRect.height) : 64;
        var margin = 12;
        var focusRect = focusTarget.getBoundingClientRect();
        var paneRect = pane.getBoundingClientRect();
        var alreadyInView =
            focusRect.top >= barBottom + 4 &&
            focusRect.bottom <= window.innerHeight - 12 &&
            paneRect.top >= barBottom - 24;
        if (alreadyInView) return;
        var paneDocTop = paneRect.top + window.scrollY;
        var focusDocTop = focusRect.top + window.scrollY;
        var targetTop = paneDocTop <= barHeight + 140 ? 0 : Math.max(0, paneDocTop - (barHeight + margin));
        if (identityVisible) {
            var projectedIdentityBottom = focusDocTop - targetTop + focusRect.height;
            if (projectedIdentityBottom > window.innerHeight - 12) {
                targetTop = Math.max(0, focusDocTop - (barHeight + margin));
            }
        }
        window.scrollTo({ top: targetTop, behavior: 'smooth' });
    }

    function setMode(mode, initial) {
        if (mode !== 'preview' && mode !== 'edit' && mode !== 'submit') mode = 'preview';
        if (mode !== 'preview' && !state.meta) {
            toast('Open a theme first.');
            mode = 'preview';
        }
        clearSubmitScrollTimer();
        state.mode = mode;
        if (mode !== 'edit') hidePreviewToolbar();
        closePlatformPop();
        if ((mode === 'edit' || mode === 'submit') && state.sourceType === 'gallery') {
            warmGalleryAssets();
        }
        document.body.setAttribute('data-mode', mode);
        each(document.querySelectorAll('[data-mode-btn]'), function (btn) {
            var active = btn.getAttribute('data-mode-btn') === mode;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        each(document.querySelectorAll('[data-pane]'), function (pane) {
            pane.hidden = pane.getAttribute('data-pane') !== mode;
        });
        if (!initial) {
            el.panelScroll.scrollTop = 0;
            syncUrl();
            scheduleWorkspaceSave(150);
        }
        each(document.querySelectorAll('[data-pane]'), function (pane) {
            if (pane.getAttribute('data-pane') !== mode) return;
            pane.setAttribute('data-i18n-dynamic', '');
            pane.removeAttribute('data-i18n-dynamic-state');
            if (window.InnioasisLocale && typeof window.InnioasisLocale.translateDynamic === 'function') {
                try {
                    window.InnioasisLocale.translateDynamic(pane);
                } catch (e) {}
            }
        });
        if (mode === 'edit') {
            scheduleThumbRefresh(60);
            maybeAskEditIntent();
        } else if (mode === 'submit') {
            /* A direct Submit link is still an entry point. Ask the same
               question here so the inline identity card never has to. */
            maybeAskEditIntent();
        } else {
            syncEditIntent();
        }
        if (mode === 'submit') {
            if (el.panelScroll) el.panelScroll.scrollTop = 0;
            submitScrollTimer = window.setTimeout(function () {
                submitScrollTimer = null;
                scrollSubmitPaneIntoView();
            }, 90);
        }
        updateChecklist();
    }

    function closeThemeChooser() {
        if (!document.body.classList.contains('studio-chooser')) return;
        document.body.classList.remove('studio-chooser');
        if (el.openTheme) el.openTheme.setAttribute('aria-expanded', 'false');
    }

    function galleryContentFolder() {
        if (!state.folder) return '';
        var source = state.variantSource || '';
        return source ? state.folder + '/Variants/' + source : state.folder;
    }

    function syncUrl() {
        renderVariantControls();
        if (!history.replaceState) return;
        var params = new URLSearchParams(location.search);
        if (state.sourceType === 'gallery' && state.folder) {
            params.set('folder', state.folder);
            if (state.variant) params.set('variant', state.variant);
            else params.delete('variant');
        } else {
            params.delete('folder');
            params.delete('variant');
        }
        params.delete('theme');
        var pendingMode =
            bootModeRequest &&
            state.sourceType === 'gallery' &&
            state.folder &&
            (!bootModeRequest.folder || bootModeRequest.folder === state.folder)
                ? bootModeRequest.mode
                : null;
        params.set('mode', pendingMode || state.mode);
        var parts = [];
        params.forEach(function (value, key) {
            parts.push(encodeQueryValue(key) + '=' + encodeQueryValue(value));
        });
        var query = parts.join('&');
        history.replaceState(null, '', location.pathname + (query ? '?' + query : ''));
    }

    /* —— Gallery themes —— */

    function galleryBasePrefix() {
        return state.galleryBaseUrl || '../';
    }

    function galleryCoverUrl(repoPath) {
        var shot = String(repoPath || '').trim();
        if (!shot) return '';
        if (/^https?:\/\//i.test(shot) || shot.charAt(0) === '/') return shot;
        var clean = shot.replace(/^\.\/+/, '').replace(/^\/+/, '');
        return galleryBasePrefix() + clean.split('/').map(encodeURIComponent).join('/');
    }

    function galleryMeta(theme, folder) {
        var cover = galleryCoverUrl(theme && (theme.screenshot || theme.screenshotPreview));
        return {
            name: (theme && theme.name) || folder || 'Untitled theme',
            author: (theme && theme.author) || '',
            authorUrl: (theme && theme.authorUrl) || '',
            desc: (theme && theme.description) || '',
            externalDownloadUrl: (theme && theme.externalDownloadUrl) || '',
            cover: cover,
            fileCount: 0,
            bytes: 0
        };
    }

    function fetchGalleryConfigWithRawFallback(folder, variant) {
        var contentPath = variant ? folder + '/Variants/' + variant : folder;
        return fetch('../' + encodePath(contentPath) + '/config.json?v=' + Date.now(), { cache: 'no-cache' })
            .then(function (res) {
                if (!res.ok) {
                    var err = new Error('config.json (' + res.status + ')');
                    err.status = res.status;
                    throw err;
                }
                return res.json().then(function (config) {
                    return { config: config, folder: folder, baseUrl: '', themeEntry: state.byFolder[folder] || null };
                });
            })
            .catch(function (localErr) {
                /* A freshly merged PR can take a few minutes to publish on the
                   CDN; fall back to raw.githubusercontent.com on main so PR
                   preview links open immediately even right after ingest. */
                if (localErr && localErr.status && localErr.status !== 404) throw localErr;
                return fetch(GITHUB_RAW_GALLERY_BASE + 'themes.json?v=' + Date.now(), { cache: 'no-store' })
                    .then(function (r) {
                        return r && r.ok ? r.json() : null;
                    })
                    .catch(function () {
                        return null;
                    })
                    .then(function (rawCatalog) {
                        var rawList = rawCatalog && Array.isArray(rawCatalog.themes)
                            ? rawCatalog.themes.filter(function (t) { return t && t.folder; })
                            : [];
                        var rawByFolder = Object.create(null);
                        rawList.forEach(function (t) { rawByFolder[t.folder] = t; });
                        var resolved = rawList.length
                            ? resolveRequestedFolder(folder, rawList, rawByFolder)
                            : folder;
                        var rawContentPath = variant ? resolved + '/Variants/' + variant : resolved;
                        return fetch(GITHUB_RAW_GALLERY_BASE + encodePath(rawContentPath) + '/config.json?v=' + Date.now(), {
                            cache: 'no-store'
                        }).then(function (rawRes) {
                            if (!rawRes.ok) throw localErr;
                            return rawRes.json().then(function (config) {
                                return {
                                    config: config,
                                    folder: resolved,
                                    baseUrl: GITHUB_RAW_GALLERY_BASE,
                                    themeEntry: rawByFolder[resolved] || state.byFolder[resolved] || null
                                };
                            });
                        });
                    });
            });
    }

    function loadGalleryTheme(folder, restoreRecord, variant) {
        if (!folder) return;
        /* Leaving a theme is a natural reload boundary too: keep the row and
           screen the reader was on before the package is replaced. */
        writeWorkspaceNow();
        var requestedFolder = folder;
        var requestedVariant = String(variant || '').trim();
        var workspaceRestore = readWorkspace(requestedFolder, requestedVariant);
        /* Drafts belong to the theme they were made in. */
        if (state.variantDraftsFolder !== folder) {
            state.variantDrafts = Object.create(null);
            state.variantDraftsFolder = folder;
        }
        state.sourceType = 'gallery';
        state.folder = folder;
        state.variant = requestedVariant;
        state.variantSource = requestedVariant;
        state.variantIsNew = false;
        state.renamedFrom = '';
        state.themeRenamed = false;
        state.galleryBaseUrl = '';
        state.galleryBlobCache = Object.create(null);
        galleryWarmFolder = '';
        galleryWarmPromise = null;
        setAssetWarmProgress(0, 0, 0);
        state.missingAssetPaths = Object.create(null);
        state.missingAssetValues = Object.create(null);
        state.config = null;
        state.compactExpanded = false;
        state.previewOk = false;
        state.formDirty = false;
        state.dirty = false;
        state.swapOpen = false;
        state.meta = galleryMeta(state.byFolder[folder], folder);
        /* Hold the declared cover until the manifest says whether it exists:
           drawing it now would request a file the theme does not ship. */
        var declaredCover = state.meta.cover;
        state.meta.cover = '';
        state.baseCover = '';
        state.localFiles = [];
        state.localFileMap = Object.create(null);
        resetAssetOverrides();
        state.assets = [];
        state.assetById = Object.create(null);
        state.selectedAssetId = null;

        if (window.Y1ThemePreview && typeof window.Y1ThemePreview.unmount === 'function') {
            window.Y1ThemePreview.unmount(el.preview);
        }
        clearLocalState();
        hideEmpty();
        setLoading(true, 'Loading ' + state.meta.name + '…');
        updateChrome();
        fillSubmitForm();
        updateChecklist();
        syncUrl();

        fetchGalleryConfigWithRawFallback(requestedFolder, requestedVariant)
            .then(function (loaded) {
                if (state.sourceType !== 'gallery' || state.folder !== requestedFolder || state.variant !== requestedVariant) return;
                var config = loaded.config;
                if (loaded.baseUrl) {
                    state.galleryBaseUrl = loaded.baseUrl;
                }
                if (loaded.folder && loaded.folder !== requestedFolder) {
                    requestedFolder = loaded.folder;
                    state.folder = loaded.folder;
                    if (bootModeRequest && bootModeRequest.folder) bootModeRequest.folder = loaded.folder;
                    syncUrl();
                }
                if (loaded.themeEntry) {
                    if (!state.byFolder[requestedFolder]) {
                        state.byFolder[requestedFolder] = loaded.themeEntry;
                        state.gallery.push(loaded.themeEntry);
                    }
                    state.meta = galleryMeta(loaded.themeEntry, requestedFolder);
                    declaredCover = state.meta.cover;
                } else if (loaded.baseUrl) {
                    declaredCover = galleryCoverUrl(requestedFolder + '/cover.jpg');
                }
                return loadMissingManifest().then(function (manifest) {
                    if (state.sourceType !== 'gallery' || state.folder !== requestedFolder || state.variant !== requestedVariant) return;
                    var manifestEntry = manifest && manifest[requestedFolder];
                    markMissingConfigValues(config, missingMapForFolder(manifest, requestedFolder));
                    state.meta.cover =
                        manifestEntry && manifestEntry.cover
                            ? galleryCoverUrl(manifestEntry.coverFallback)
                            : declaredCover;
                    state.config = config;
                    applyBlankSlots(state.config);
                    state.configBase = cloneJson(state.config);
                    var info = (config && config.theme_info) || {};
                    if (info.title) state.meta.name = info.title;
                    if (info.author) state.meta.author = info.author;
                    if (info.authorUrl) state.meta.authorUrl = info.authorUrl;
                    if (info.description) state.meta.desc = info.description;
                    if (info.externalDownloadUrl) state.meta.externalDownloadUrl = info.externalDownloadUrl;
                    state.baseCover = state.meta.cover;
                    if (restoreRecord) applyRecovery(restoreRecord);
                    /* The package is read from the look's own folder, which is
                       the draft's source when the look is still in this tab. */
                    applyStoredThemeVariant(restoreRecord);
                    /* The last row and screen are editor position, not theme
                       content. They are restored after the package's own
                       config and recovery snapshot, before the first paint. */
                    applyWorkspace(workspaceRestore);
                    rebuildAssets();
                    updateChrome();
                    fillSubmitForm();
                    /* fillSubmitForm starts a fresh intent; put back the answer
                       saved with this editor position before Edit opens. */
                    applyWorkspaceEditIntent(workspaceRestore);
                    applyBootMode(requestedFolder);
                    if (restoreRecord && restoreRecord.variantDraft !== true) finishRecovery(restoreRecord);
                    syncDraftDirty();
                    saveVariantSession();
                    updateChecklist();
                    trackStudioGalleryVisit(requestedFolder, state.meta, state.byFolder[requestedFolder]);
                    if (loaded.baseUrl) {
                        toast('Showing the latest version from GitHub while the live site finishes updating.');
                    }
                    syncY2FileManagerToast();
                    return mountPreview({
                        freshView: true,
                        restoreSnapshot: workspaceRestore && workspaceRestore.previewState
                    }).then(function () {
                        restoreWorkspaceScroll(workspaceRestore);
                    });
                });
            })
            .catch(function (err) {
                if (state.sourceType !== 'gallery' || state.folder !== requestedFolder) return;
                showPreviewError(err);
            });
    }

    function applyBootMode(folder) {
        if (!bootModeRequest) return;
        var request = bootModeRequest;
        if (request.folder && folder && request.folder !== folder) return;
        bootModeRequest = null;
        setMode(request.mode);
        if (request.panel === 'manage' || request.panel === 'remove' || request.panel === 'details') {
            window.setTimeout(function () {
                openManage(request.panel === 'manage' ? '' : request.panel);
            }, 120);
        }
    }

    function populateThemeSelect(query) {
        var q = String(query || '').trim().toLowerCase();
        var list = state.gallery;
        if (q) {
            list = list.filter(function (theme) {
                var haystack = [theme.name, theme.folder, theme.author, theme.description]
                    .join(' ')
                    .toLowerCase();
                return haystack.indexOf(q) !== -1;
            });
        }
        /* The whole catalogue goes in the picker: capping it at 120 hid every
           theme after the C's and left the rest reachable only by filtering. */
        el.themeSelect.innerHTML = '';
        el.themeSelect.appendChild(
            new Option(state.sourceType === 'local' ? 'Local package (not in gallery)' : 'Choose a gallery theme…', '')
        );
        list.forEach(function (theme) {
            var label = theme.name || theme.folder;
            if (theme.author) label += ' · ' + theme.author;
            el.themeSelect.appendChild(new Option(label, theme.folder));
        });
        if (state.sourceType === 'gallery' && state.folder && optionExists(state.folder)) {
            el.themeSelect.value = state.folder;
        }
        el.themeCount.textContent = q
            ? list.length
                ? list.length + (list.length === 1 ? ' match' : ' matches')
                : 'No matching themes'
            : 'All ' + state.gallery.length + ' gallery themes';
        if (!q) updateThemeSelectValue();
    }

    function optionExists(value) {
        for (var i = 0; i < el.themeSelect.options.length; i += 1) {
            if (el.themeSelect.options[i].value === value) return true;
        }
        return false;
    }

    function updateThemeSelectValue() {
        var placeholder = el.themeSelect.options[0];
        if (state.sourceType === 'gallery' && state.folder) {
            if (placeholder && placeholder.value === '') placeholder.text = 'Choose a gallery theme…';
            /* A deep link can name a theme the picker was never rebuilt for, so
               make sure the loaded theme always has its own option. */
            if (!optionExists(state.folder)) {
                var theme = state.byFolder[state.folder];
                var label = (theme && theme.name) || state.folder;
                if (theme && theme.author) label += ' · ' + theme.author;
                el.themeSelect.insertBefore(new Option(label, state.folder), el.themeSelect.options[1] || null);
            }
            el.themeSelect.value = state.folder;
            return;
        }
        if (placeholder && placeholder.value === '') placeholder.text = 'Local package (not in gallery)';
        el.themeSelect.value = '';
    }

    /* —— Preview —— */

    var previewMountSeq = 0;

    function isExternalDownloadTheme(metaObj, catalogEntry) {
        if (catalogEntry && String(catalogEntry.sourceType || '').toLowerCase() === 'external') return true;
        var raw = String(
            (metaObj && metaObj.externalDownloadUrl) ||
                (catalogEntry && catalogEntry.externalDownloadUrl) ||
                ''
        ).trim();
        if (!raw) return false;
        if (window.ThemePackaging && typeof window.ThemePackaging.effectiveExternalDownloadUrl === 'function') {
            return !!window.ThemePackaging.effectiveExternalDownloadUrl(raw);
        }
        return /^https?:\/\//i.test(raw);
    }

    function trackStudioGalleryVisit(folder, metaObj, catalogEntry) {
        if (!folder || !window.ThemeAnalytics) return;
        try {
            if (typeof window.ThemeAnalytics.trackPageView === 'function') {
                window.ThemeAnalytics.trackPageView(folder, 'studio');
            }
            if (
                isExternalDownloadTheme(metaObj, catalogEntry) &&
                typeof window.ThemeAnalytics.trackZipDownload === 'function'
            ) {
                window.ThemeAnalytics.trackZipDownload(folder, 'studio');
            }
        } catch (e) {}
    }

    function waitForCanvasMedia(root, timeoutMs) {
        var promises = [];
        if (root) {
            Array.prototype.forEach.call(root.querySelectorAll('img'), function (img) {
                if (!img.getAttribute('src')) return;
                if (img.complete && img.naturalWidth > 0) return;
                promises.push(
                    new Promise(function (resolve) {
                        var done = false;
                        var finish = function () {
                            if (done) return;
                            done = true;
                            resolve();
                        };
                        img.addEventListener('load', finish, { once: true });
                        img.addEventListener('error', finish, { once: true });
                        if (typeof img.decode === 'function') {
                            img.decode().then(finish, finish);
                        }
                    })
                );
            });
            Array.prototype.forEach.call(root.querySelectorAll('[style*="blob:"]'), function (node) {
                var bg = node.style && node.style.backgroundImage;
                if (!bg) return;
                var match = /url\(["']?(blob:[^"')]+)["']?\)/i.exec(bg);
                if (!match || !match[1]) return;
                promises.push(
                    new Promise(function (resolve) {
                        var probe = new Image();
                        probe.onload = resolve;
                        probe.onerror = resolve;
                        probe.src = match[1];
                    })
                );
            });
        }
        if (document.fonts && document.fonts.ready) {
            promises.push(document.fonts.ready.catch(function () {}));
        }
        if (!promises.length) return Promise.resolve();
        return Promise.race([
            Promise.all(promises),
            new Promise(function (resolve) {
                window.setTimeout(resolve, timeoutMs || 700);
            })
        ]);
    }

    function mergeStatusIntoSnapshot(snap) {
        if (!snap || !state.statusState) return snap;
        var out = Object.assign({}, snap);
        Object.keys(state.statusState).forEach(function (key) {
            var val = state.statusState[key];
            if (val !== undefined) out[key] = val;
        });
        return out;
    }

    function shouldPreserveScreenForAsset(assetPath, snap) {
        if (!snap || !assetPath) return false;
        var p = String(assetPath);
        if (p === 'fontFamily') return true;
        if (/^statusConfig\./.test(p)) return true;
        if (p === 'desktopWallpaper' || p === 'desktopMask') return snap.themeViewId === 'home';
        if (p === 'globalWallpaper' || p === 'settingConfig.settingMask') return snap.themeViewId === 'settings';
        if (/^(itemConfig|menuConfig)\./.test(p)) {
            return (
                snap.themeViewId === 'home' ||
                snap.themeViewId === 'settings' ||
                snap.themeViewId === 'music_folders' ||
                snap.themeViewId === 'settingsEqualizer'
            );
        }
        return false;
    }

    function previewThemeCatalog() {
        var out = [];
        (state.gallery || []).forEach(function (theme) {
            if (!theme || !theme.folder) return;
            out.push({
                name: theme.name || theme.folder,
                folder: theme.folder,
                variant: '',
                coverUrl: galleryCoverUrl(theme.screenshotPreview || theme.screenshot)
            });
            var variants = Array.isArray(theme.variantFolders) ? theme.variantFolders : [];
            variants.forEach(function (variant) {
                var name = String(variant || '').trim();
                if (!name) return;
                var shot = theme.variantScreenshots && theme.variantScreenshots[name];
                out.push({
                    name: name,
                    folder: theme.folder,
                    variant: name,
                    coverUrl: shot
                        ? galleryCoverUrl(shot)
                        : galleryFileUrl(theme.folder + '/Variants/' + name, 'cover.jpg')
                });
            });
        });
        return out;
    }

    function requestPreviewThemeRename(entry) {
        if (!entry || !entry.folder || state.sourceType !== 'gallery') return false;
        if (entry.folder !== state.folder) return false;
        var action = state.variant ? renameVariation() : renameTheme();
        if (action && typeof action.then === 'function') {
            action
                .then(function () {
                    if (state.sourceType === 'gallery' && state.folder === entry.folder) {
                        mountPreview({ preserveScreen: true });
                    }
                })
                .catch(function () {});
        }
        return true;
    }

    function requestPreviewThemeSwitch(entry) {
        return new Promise(function (resolve) {
            var modal = document.getElementById('studio-theme-switch-modal');
            var nameNode = document.getElementById('studio-theme-switch-name');
            var confirm = document.getElementById('studio-theme-switch-confirm');
            var cancel = document.getElementById('studio-theme-switch-cancel');
            if (!modal || !confirm || !cancel) {
                resolve(false);
                return;
            }
            var settled = false;
            function finish(accepted) {
                if (settled) return;
                settled = true;
                modal.hidden = true;
                document.removeEventListener('keydown', onKey);
                confirm.onclick = null;
                cancel.onclick = null;
                resolve(accepted);
            }
            function onKey(event) {
                if (event.key === 'Escape') finish(false);
            }
            if (nameNode) {
                nameNode.textContent = '\u201c' + (entry.name || entry.folder || 'this theme') + '\u201d';
            }
            modal.hidden = false;
            document.addEventListener('keydown', onKey);
            confirm.onclick = function () {
                var folder = entry.folder;
                var variant = entry.variant || '';
                finish(true);
                if (!folder) return;
                if (folder === state.folder && variant === (state.variant || '')) return;
                loadGalleryTheme(folder, null, variant);
            };
            cancel.onclick = function () {
                finish(false);
            };
            window.setTimeout(function () {
                if (!settled) confirm.focus({ preventScroll: true });
            }, 30);
        });
    }

    function mountPreview(opts) {
        opts = opts || {};
        syncPreviewTargetFirmware();
        if (!window.Y1ThemePreview || typeof window.Y1ThemePreview.mount !== 'function') {
            return Promise.reject(new Error('The preview engine did not load.'));
        }
        if (thumbRefreshTimer) {
            window.clearTimeout(thumbRefreshTimer);
            thumbRefreshTimer = null;
        }
        var mountSeq = ++previewMountSeq;
        var restoreSnapshot =
            opts.restoreSnapshot && typeof opts.restoreSnapshot === 'object'
                ? cloneJson(opts.restoreSnapshot)
                : null;
        if (restoreSnapshot) {
            restoreSnapshot.dialogVisible = false;
            restoreSnapshot.dialogTitle = '';
            restoreSnapshot.dialogMessage = '';
            restoreSnapshot.dialogOptions = [];
        }
        var prevApi = !opts.freshView && el.preview ? el.preview._y1TpApi : null;
        var prevSnap =
            prevApi && typeof prevApi.snapshotState === 'function'
                ? mergeStatusIntoSnapshot(prevApi.snapshotState())
                : null;
        hideEmpty();
        window.Y1ThemePreview.unmount(el.preview);
        el.preview.innerHTML = '';

        var options = {
            catalogFolder: state.sourceType === 'gallery' ? state.folder : '__studio_local__',
            variantSegment: state.sourceType === 'gallery' ? state.variantSource || '' : '',
            mode: 'full',
            deviceMode: state.previewDeviceMode || 'both',
            firmware: state.firmwareVersions,
            compactControls: true,
            /* Empty and hidden status artwork still needs a target in the
               editor: the wrapper is 25px even when its bitmap is blank. */
            editableSlots: true,
            /* The Studio edits artwork, not playback: the four transport
               buttons are enough, and the fifth toggles the options beside the
               selected element instead of expanding a scroll wheel. */
            hideWheel: true,
            compactExpanded: false,
            onOptionsToggle: function () {
                return togglePreviewToolbar();
            },
            spec: state.config,
            simState: state.statusState,
            buildFileUrl: state.sourceType === 'gallery' ? galleryFileUrl : localFileUrl,
            previewMeta: {
                trackTitle: state.meta.name || 'Untitled theme',
                trackArtist: state.meta.author || 'Unknown author',
                trackAlbum: (state.meta.desc || 'Y1 Theme').slice(0, 96)
            },
            themeCatalog:
                state.sourceType === 'gallery' && state.gallery.length ? previewThemeCatalog() : [],
            onThemeRenameRequest: requestPreviewThemeRename,
            onThemeSwitchRequest: requestPreviewThemeSwitch
        };

        return window.Y1ThemePreview.mount(el.preview, options).then(function () {
            if (mountSeq !== previewMountSeq) return;
            var api = el.preview ? el.preview._y1TpApi : null;
            var focusId = opts.focusAssetId || '';
            if (api) {
                if (!focusId && restoreSnapshot && typeof api.restoreState === 'function') {
                    /* Coming back from a reload: the reader's screen and menu
                       row win over the simulator's Home default. */
                    api.restoreState(restoreSnapshot);
                } else if (focusId) {
                    /* Swapping the file under the element being edited must not
                       also navigate: the reader is looking at that screen. */
                    var keepScreen =
                        (opts.preserveScreen === true || shouldPreserveScreenForAsset(focusId, prevSnap)) &&
                        prevSnap &&
                        typeof api.restoreState === 'function';
                    if (keepScreen) {
                        api.restoreState(prevSnap);
                    } else {
                        var revealed = typeof api.revealAsset === 'function' && api.revealAsset(focusId) !== false;
                        if (!revealed && prevSnap && typeof api.restoreState === 'function') {
                            api.restoreState(prevSnap);
                        }
                    }
                } else if (prevSnap && typeof api.restoreState === 'function') {
                    api.restoreState(prevSnap);
                }
            }
            state.previewOk = true;
            setLoading(false);
            updateChecklist();
            if (state.selectedAssetId) highlightPreviewAsset(state.selectedAssetId);
            if (previewToolbar && !previewToolbar.hidden) showPreviewToolbar(previewToolbarAssetId);
            syncOriginalityNotice();

            return waitForCanvasMedia(el.preview, 700).then(function () {
                if (mountSeq !== previewMountSeq) return;
                thumbAwaitedUrls = Object.create(null);
                if (state.mode === 'edit') {
                    refreshThumbLayers();
                    if (state.selectedAssetId) {
                        var sel = state.assetById[state.selectedAssetId];
                        if (
                            (sel && sel.kind === 'font') ||
                            (el.assetPreview && !el.assetPreview.classList.contains('has-live-crop'))
                        ) {
                            updateAssetDetail();
                        }
                        highlightPreviewAsset(state.selectedAssetId);
                    }
                    scheduleThumbRefresh(350);
                }
                /* Selection belongs to the reader, not to the render: after a
                   rebuilt list or preview, keep the edited row in view and the
                   element outlined. */
                if (focusId && state.assetById[focusId] && state.selectedAssetId === focusId) {
                    highlightPreviewAsset(focusId);
                    /* The reader already has this row selected; replacing the file
                       must not re-centre the tray under them. */
                    focusTrayAsset(focusId, { scroll: false });
                    if (previewToolbar && !previewToolbar.hidden) showPreviewToolbar(focusId);
                }
            });
        });
    }

    function galleryFileUrl(contentFolder, relativePath, skipOverrides) {
        var overrideKey = localKey('', relativePath);
        if (!skipOverrides && state.assetOverrides[overrideKey] && state.assetOverrides[overrideKey].url) {
            return state.assetOverrides[overrideKey].url;
        }
        var folder = String(contentFolder || '')
            .replace(/^\.\/+/, '')
            .replace(/\/+$/, '');
        var path = String(relativePath || '')
            .replace(/\\/g, '/')
            .replace(/^\.\/+/, '')
            .replace(/^\/+/, '');
        var stack = folder.split('/').filter(Boolean);
        path.split('/').forEach(function (segment) {
            if (!segment || segment === '.') return;
            if (segment === '..') {
                if (stack.length) stack.pop();
                return;
            }
            stack.push(segment);
        });
        return galleryBasePrefix() + stack.map(encodeURIComponent).join('/');
    }

    function localFileUrl(contentFolder, relativePath) {
        var overrideKey = localKey('', relativePath);
        if (state.assetOverrides[overrideKey] && state.assetOverrides[overrideKey].url) {
            return state.assetOverrides[overrideKey].url;
        }
        if (!state.localMap) return '';
        var key = localKey(contentFolder, relativePath);
        return state.localMap[key] || '';
    }

    function localKey(contentFolder, relativePath) {
        var path = String(relativePath || '')
            .replace(/\\/g, '/')
            .replace(/^\.\/+/, '')
            .replace(/^\/+/, '');
        var stack = [];
        path.split('/').forEach(function (segment) {
            if (!segment || segment === '.') return;
            if (segment === '..') {
                if (stack.length) stack.pop();
                return;
            }
            stack.push(segment);
        });
        return stack.join('/').toLowerCase();
    }

    function setCover(img, wrap, url) {
        if (!img || !wrap) return;
        img.onload = function () {
            wrap.classList.add('has-image');
        };
        img.onerror = function () {
            wrap.classList.remove('has-image');
            img.removeAttribute('src');
        };
        if (!url) {
            wrap.classList.remove('has-image');
            img.removeAttribute('src');
            img.alt = '';
            return;
        }
        img.alt = ((state.meta && state.meta.name) || 'Theme') + ' cover';
        img.src = url;
    }

    function updateChrome() {
        var meta = state.meta || {};
        var isLocalSource = state.sourceType === 'local';
        var hasTheme = !!state.meta;
        document.body.classList.toggle('has-theme', hasTheme);
        /* Opening a theme answers the picker, so the player comes back. */
        if (hasTheme) closeThemeChooser();
        el.title.textContent = hasTheme ? meta.name || 'Untitled theme' : 'Theme Studio';
        el.byline.textContent = hasTheme
            ? meta.author
                ? 'by ' + meta.author
                : 'Author not listed'
            : 'Preview, remix and submit a Y1 or Y2 theme.';
        el.sourceLabel.textContent = isLocalSource ? 'Local package' : 'Gallery theme';
        el.sourceDetail.textContent = isLocalSource
            ? meta.fileCount
                ? fileCountLabel(meta.fileCount)
                : 'this device'
            : hasTheme
              ? state.folder || ''
              : 'not opened';
        el.sourceChip.textContent = isLocalSource ? 'Local' : hasTheme ? 'Gallery' : 'No theme';
        el.commandContext.textContent = hasTheme
            ? (meta.name || 'Theme') + (meta.author ? ' · ' + meta.author : '')
            : 'Open a theme, or choose one from the gallery';

        el.sourceName.textContent = meta.name || '—';
        el.sourceAuthor.textContent = isLocalSource
            ? 'Opened from this device'
            : meta.author
              ? 'by ' + meta.author
              : 'Author not listed';
        el.sourceDesc.textContent = hasTheme ? meta.desc || 'No description in this package.' : '';
        el.packageName.textContent = meta.name || '—';
        el.packageSource.textContent = isLocalSource
            ? fileCountLabel(meta.fileCount || 0) + ' · local' + (meta.bytes ? ' · ' + formatBytes(meta.bytes) : '')
            : 'Gallery theme · ' + (state.folder || '');

        setCover(el.cover, el.coverWrap, hasTheme ? meta.cover : '');
        setCover(el.submitCover, el.submitCoverWrap, hasTheme ? meta.cover : '');
        if (el.swap) el.swap.hidden = !hasTheme;
        if (el.swapPanel) el.swapPanel.hidden = hasTheme && !state.swapOpen;
        if (el.unsaved) el.unsaved.hidden = !state.dirty;
        each(document.querySelectorAll('[data-mode-btn]'), function (btn) {
            var isPreview = btn.getAttribute('data-mode-btn') === 'preview';
            btn.disabled = !hasTheme && !isPreview;
        });
        if (el.startEdit) el.startEdit.disabled = !hasTheme;
        if (el.editBack) el.editBack.disabled = !hasTheme;
        if (el.editSubmit) el.editSubmit.disabled = !hasTheme;
        if (el.save) el.save.disabled = !hasTheme || state.busy;
        if (el.tryDevice) el.tryDevice.disabled = !hasTheme || state.busy;
        if (hasTheme) updateThemeSelectValue();
        renderAssets();
        refreshPlatformChip();
        syncManageVisibility();
    }

    /* —— Inspector content —— */

    function updatePalette() {
        if (!el.palette) return;
        var config = state.config || {};
        var item = config.itemConfig || {};
        var menu = config.menuConfig || {};
        var status = config.statusConfig || {};
        var entries = [
            ['Item text', item.itemTextColor],
            ['Selected item text', item.itemSelectedTextColor],
            ['Menu item text', menu.menuItemTextColor],
            ['Selected menu text', menu.menuItemSelectedTextColor],
            ['Menu', menu.menuBackgroundColor],
            ['Status text', STATUS_TEXT_COLOR],
            ['Status bar', status.statusBarColor]
        ];
        el.palette.innerHTML = '';
        var shown = 0;
        entries.forEach(function (entry) {
            var value = String(entry[1] || '').trim();
            if (!isColor(value)) return;
            var row = document.createElement('div');
            row.className = 'studio-swatch';
            var swatch = document.createElement('i');
            swatch.style.background = value;
            swatch.setAttribute('aria-hidden', 'true');
            var label = document.createElement('span');
            label.textContent = entry[0];
            row.appendChild(swatch);
            row.appendChild(label);
            el.palette.appendChild(row);
            shown += 1;
        });
        if (!shown) {
            var empty = document.createElement('p');
            empty.className = 'studio-hint';
            empty.textContent = 'This package does not declare colors.';
            el.palette.appendChild(empty);
        }
    }

    function isColor(value) {
        return /^(#([0-9a-f]{3,8})|rgba?\(|hsla?\(|oklch\(|color\()/i.test(String(value || '').trim());
    }

    function colorPickerValue(value) {
        var text = String(value || '').trim();
        var hex = text.match(/^#([0-9a-f]{3,8})$/i);
        if (hex) {
            var digits = hex[1];
            if (digits.length === 3) {
                return '#' + digits.charAt(0) + digits.charAt(0) + digits.charAt(1) + digits.charAt(1) + digits.charAt(2) + digits.charAt(2);
            }
            return '#' + digits.slice(0, 6);
        }
        var rgb = text.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        if (rgb) {
            return (
                '#' +
                [rgb[1], rgb[2], rgb[3]]
                    .map(function (part) {
                        return ('0' + Math.max(0, Math.min(255, Number(part) || 0)).toString(16)).slice(-2);
                    })
                    .join('')
            );
        }
        return '#000000';
    }

    function collectColorDefinitions(config) {
        var defs = [];
        var seen = Object.create(null);
        function walk(node, path, topKey) {
            if (!node || typeof node !== 'object') return;
            if (topKey === 'theme_info' || topKey === 'source_info') return;
            if (Array.isArray(node)) {
                node.forEach(function (value, index) {
                    walk(value, path + '.' + index, topKey);
                });
                return;
            }
            Object.keys(node).forEach(function (key) {
                var value = node[key];
                var childPath = path ? path + '.' + key : key;
                /* The status bar's ink is fixed white on the device, so it is
                   not one of the editable colours. */
                if (childPath === 'statusConfig.statusTextColor') return;
                if (typeof value === 'string') {
                    if (!isColor(value) || seen[childPath]) return;
                    seen[childPath] = true;
                    defs.push({
                        path: childPath,
                        value: value.trim(),
                        section: assetSection(topKey || key),
                        label: assetLabel(key, childPath)
                    });
                    return;
                }
                walk(value, childPath, topKey || key);
            });
        }
        walk(config, '', '');
        defs.sort(function (a, b) {
            return a.section === b.section ? a.label.localeCompare(b.label) : a.section.localeCompare(b.section);
        });
        return defs;
    }

    function scheduleColorPreview() {
        if (state.colorPreviewTimer) window.clearTimeout(state.colorPreviewTimer);
        state.colorPreviewTimer = window.setTimeout(function () {
            state.colorPreviewTimer = null;
            if (state.config) remountPreview('Applying colour changes…');
        }, 320);
    }

    /* Colours that belong with whatever the reader just clicked. A status
       icon and the strip's text share a bar; a menu row and the palette that
       draws its selected and unselected states share a list. */
    function colorDefForPath(path) {
        var defs = collectColorDefinitions(state.config || {});
        for (var i = 0; i < defs.length; i++) {
            if (defs[i].path === path) return defs[i];
        }
        return null;
    }

    function colorChannels(value) {
        var text = String(value || '').trim();
        var hex = /^#([0-9a-f]{3,8})$/i.exec(text);
        if (hex) {
            var digits = hex[1];
            if (digits.length === 3 || digits.length === 4) {
                digits = digits.split('').map(function (ch) { return ch + ch; }).join('');
            }
            if (digits.length === 6 || digits.length === 8) {
                return {
                    r: parseInt(digits.slice(0, 2), 16),
                    g: parseInt(digits.slice(2, 4), 16),
                    b: parseInt(digits.slice(4, 6), 16),
                    a: digits.length === 8 ? parseInt(digits.slice(6, 8), 16) / 255 : 1
                };
            }
        }
        return null;
    }

    function colorLuma(channels) {
        return channels ? (0.299 * channels.r + 0.587 * channels.g + 0.114 * channels.b) / 255 : 0;
    }

    function autoStatusTextColor() {
        /* One look, always: the player paints status bar text in white whatever
           config.json says, so the Studio does not offer a colour the player
           would ignore. */
        return STATUS_TEXT_COLOR;
    }

    /* Text colours belong with the font: the face and the ink are one choice.
       They stay in the normal colour editor as well, but the Font family tray
       offers them together so a theme can be tuned in one place. */
    var TEXT_COLOR_PATHS = [
        'itemConfig.itemTextColor',
        'itemConfig.itemSelectedTextColor',
        'menuConfig.menuItemTextColor',
        'menuConfig.menuItemSelectedTextColor',
        'dialogConfig.dialogOptionTextColor',
        'dialogConfig.dialogOptionSelectedTextColor',
        'dialogConfig.dialogTextColor'
    ];

    function typographyColorDefs() {
        return colorDefsForPaths(TEXT_COLOR_PATHS);
    }

    function relatedColorPaths(anchorId) {
        if (!anchorId) return [];
        if (anchorId === 'fontFamily') return TEXT_COLOR_PATHS.slice();
        if (/^statusConfig\./.test(anchorId)) {
            return ['statusConfig.statusBarColor'];
        }
        if (/^(desktopMask$|settingConfig\.settingMask$)/.test(anchorId)) {
            return [
                'itemConfig.itemTextColor',
                'itemConfig.itemSelectedTextColor',
                'menuConfig.menuItemTextColor',
                'menuConfig.menuItemSelectedTextColor',
                'menuConfig.menuBackgroundColor'
            ];
        }
        if (/^(homePageConfig|menuConfig)\./.test(anchorId)) {
            return [
                'itemConfig.itemTextColor',
                'itemConfig.itemSelectedTextColor',
                'menuConfig.menuItemTextColor',
                'menuConfig.menuItemSelectedTextColor',
                'menuConfig.menuBackgroundColor'
            ];
        }
        if (/^dialogConfig\./.test(anchorId)) {
            return [
                'dialogConfig.dialogOptionTextColor',
                'dialogConfig.dialogOptionSelectedTextColor',
                'dialogConfig.dialogTextColor',
                'dialogConfig.dialogBackgroundColor'
            ];
        }
        if (/^(itemConfig|fileConfig|settingConfig|playerConfig)\./.test(anchorId)) {
            return [
                'itemConfig.itemTextColor',
                'itemConfig.itemSelectedTextColor',
                'menuConfig.menuBackgroundColor'
            ];
        }
        return [];
    }

    function colorDefsForPaths(paths) {
        var out = [];
        (paths || []).forEach(function (path) {
            var def = colorDefForPath(path);
            if (def) {
                out.push(def);
                return;
            }
            if (path === 'statusConfig.statusBarColor') {
                out.push({ path: path, value: '', label: 'Status bar background', section: 'Status bar' });
            }
        });
        return out;
    }

    function createColorRow(def) {
        var row = document.createElement('div');
        row.className = 'studio-color-row';
        row.setAttribute('data-color-path', def.path);
        var label = document.createElement('label');
        label.textContent = def.label;
        var code = document.createElement('code');
        code.textContent = def.path;
        code.title = def.path;
        var picker = document.createElement('input');
        picker.type = 'color';
        picker.value = colorPickerValue(def.value) || '#000000';
        picker.setAttribute('aria-label', def.label + ' colour picker');
        var text = document.createElement('input');
        text.type = 'text';
        text.className = 'studio-color-value';
        text.value = def.value;
        text.spellcheck = false;
        text.setAttribute('aria-label', def.label + ' value');

        function commit(value) {
            var clean = String(value || '').trim();
            if (clean) writePath(state.config || {}, def.path, clean);
            else deletePath(state.config || {}, def.path);
            if (String(def.path).indexOf('solarConfig.') === 0) ensureSolarPreviewTarget();
            markDirty();
            scheduleColorPreview();
        }
        picker.addEventListener('input', function () {
            text.value = picker.value;
            commit(picker.value);
        });
        text.addEventListener('input', function () {
            picker.value = colorPickerValue(text.value) || picker.value;
        });
        text.addEventListener('change', function () {
            commit(text.value);
        });

        var copy = document.createElement('div');
        copy.className = 'studio-color-copy';
        copy.appendChild(label);
        copy.appendChild(code);
        row.appendChild(copy);
        row.appendChild(picker);
        row.appendChild(text);
        return row;
    }

    function renderColorEditor() {
        if (!el.colorEditor) return;
        var defs = collectColorDefinitions(state.config || {});
        el.colorEditor.innerHTML = '';
        el.colorEditor.hidden = defs.length === 0;
        if (!defs.length) return;

        var head = document.createElement('div');
        head.className = 'studio-color-editor-head';
        var title = document.createElement('p');
        title.className = 'studio-eyebrow';
        title.textContent = 'Colours';
        var hint = document.createElement('span');
        hint.textContent = defs.length + ' editable values';
        head.appendChild(title);
        head.appendChild(hint);
        el.colorEditor.appendChild(head);

        var groups = Object.create(null);
        defs.forEach(function (def) {
            if (!groups[def.section]) groups[def.section] = [];
            groups[def.section].push(def);
        });
        Object.keys(groups).forEach(function (sectionName) {
            var group = document.createElement('details');
            group.className = 'studio-color-group';
            /* Trays open on demand only. What the reader expands is remembered
               so a colour edit that re-renders the list does not snap the group
               shut under their hands. */
            var trayKey = 'color:' + sectionName;
            group.open = !!state.openTrays[trayKey];
            group.addEventListener('toggle', function () {
                state.openTrays[trayKey] = group.open;
            });
            var summary = document.createElement('summary');
            var groupTitle = document.createElement('span');
            groupTitle.textContent = sectionName;
            var count = document.createElement('span');
            count.className = 'studio-asset-group-count';
            count.textContent = groups[sectionName].length;
            summary.appendChild(groupTitle);
            summary.appendChild(count);
            group.appendChild(summary);

            groups[sectionName].forEach(function (def) {
                group.appendChild(createColorRow(def));
            });
            el.colorEditor.appendChild(group);
        });
    }

    function updateTypography() {
        var font = state.config && state.config.fontFamily;
        if (!font) {
            el.font.textContent = 'Theme default';
            return;
        }
        var name = String(font).replace(/\\/g, '/').split('/').pop();
        el.font.textContent = name;
    }

    function updateScreens() {
        var config = state.config || {};
        var home = config.homePageConfig || {};
        var count = 0;
        Object.keys(home).forEach(function (key) {
            if (/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(String(home[key] || ''))) count += 1;
        });
        var rows = [
            ['Home', count ? count + ' items' : 'layout'],
            ['Music', 'list'],
            ['Now Playing', 'mock track'],
            ['Settings', 'menu'],
            ['Dialog', 'modal']
        ];
        el.screens.innerHTML = '';
        rows.forEach(function (row) {
            var span = document.createElement('span');
            span.className = 'studio-screen';
            var strong = document.createElement('strong');
            strong.textContent = row[0];
            span.appendChild(strong);
            span.appendChild(document.createTextNode(row[1]));
            el.screens.appendChild(span);
        });
    }

    /* —— Asset editor —— */

    var SECTION_LABELS = {
        themeCover: 'Theme art',
        desktopWallpaper: 'Theme art',
        globalWallpaper: 'Theme art',
        desktopMask: 'Theme art',
        homePageConfig: 'Home screen',
        mainMenuConfig: 'Main menu',
        subMenuConfig: 'Menus',
        menuConfig: 'Menus',
        itemConfig: 'List items',
        dialogConfig: 'Dialogs',
        statusConfig: 'Status bar',
        musicConfig: 'Music',
        videoConfig: 'Video',
        photoConfig: 'Photos',
        ebookConfig: 'Ebooks',
        fmConfig: 'FM radio',
        bluetoothConfig: 'Bluetooth',
        settingConfig: 'Settings',
        settingsConfig: 'Settings',
        solarConfig: 'Solar',
        bootConfig: 'Boot and shutdown',
        clockConfig: 'Clock',
        calculatorConfig: 'Calculator',
        calendarConfig: 'Calendar',
        fileConfig: 'Files',
        fileManagerConfig: 'Files',
        fontFamily: 'Font family',
        theme_info: 'Listing metadata',
        source_info: 'Source metadata'
    };

    var LABELS = {
        themeCover: 'Theme cover',
        desktopWallpaper: 'Home wallpaper',
        globalWallpaper: 'Global wallpaper',
        desktopMask: 'Home overlay mask',
        fontFamily: 'Theme font',
        itemTextColor: 'Item text',
        itemSelectedTextColor: 'Selected item text',
        menuItemTextColor: 'Menu item text',
        menuItemSelectedTextColor: 'Selected menu item text',
        dialogOptionTextColor: 'Dialog option text',
        dialogOptionSelectedTextColor: 'Selected dialog option text',
        dialogTextColor: 'Dialog text',
        nowPlayingBackground: 'Now playing background',
        nowPlayingAlbumArt: 'Album art placeholder',
        albumArtDefault: 'Default album art',
        backgroundImage: 'Background',
        selectedBackground: 'Selected background',
        menuBackground: 'Menu background',
        itemBackground: 'Item background',
        itemSelectedBackground: 'Item selected background',
        itemRightArrow: 'Item right arrow',
        menuItemBackground: 'Menu item background',
        menuItemSelectedBackground: 'Menu item selected background',
        dialogOptionBackground: 'Dialog option background',
        dialogOptionSelectedBackground: 'Dialog option selected background',
        folderIcon: 'Folder icon',
        musicIcon: 'Music file icon',
        fileManager: 'File manager icon',
        battery: 'Battery',
        batteryCharging: 'Charging battery',
        playing: 'Playing icon',
        pause: 'Pause icon',
        stop: 'Stop icon',
        fmPlaying: 'Radio playing icon',
        audiobookPlaying: 'Audiobook playing icon',
        blConnected: 'Bluetooth connected icon',
        blConnecting: 'Bluetooth connecting icon',
        blDisconnected: 'Bluetooth off icon',
        headsetWithMic: 'Headset with mic icon',
        headsetWithoutMic: 'Headset without mic icon',
        settingMask: 'Settings overlay mask',
        wallpaper: 'Wallpaper',
        shutdown: 'Shutdown icon',
        launcher: 'Rockbox / Launcher',
        categoryKeysWheel: 'Settings: Keys & Wheel',
        categoryAudio: 'Settings: Audio',
        categoryDisplay: 'Settings: Display',
        categoryPersonalization: 'Settings: Personalization',
        categoryFilesStorage: 'Settings: Files & Storage',
        categorySystem: 'Settings: System',
        headphoneGainLow: 'Headphone gain (Low)',
        headphoneGainStandard: 'Headphone gain (Standard)',
        headphoneGainHigh: 'Headphone gain (High)',
        headphoneGainMaximum: 'Headphone gain (Maximum)',
        speakerOn: 'Speaker (On)',
        speakerOff: 'Speaker (Off)',
        wheelSensitivityLow: 'Click wheel sensitivity (Low)',
        wheelSensitivityStandard: 'Click wheel sensitivity (Standard)',
        wheelSensitivityHigh: 'Click wheel sensitivity (High)',
        wheelVolumeOn: 'Click wheel volume (On)',
        wheelVolumeOff: 'Click wheel volume (Off)',
        scrollbarThumb: 'Scrollbar thumb',
        bootLogo: 'Boot logo',
        shutdownLogo: 'Shutdown logo'
    };

    /* Firmware provenance hints grounded in reverse engineering Y1 1.7.6–3.1.2
       and Y2 3.1.7–3.2.8 stock firmwares (y1-community/y1-stock-rom). */
    var Y2_OPTIONAL_SETTING_SLOTS = [
        ['settingConfig.categoryKeysWheel', 'Settings: Keys & Wheel'],
        ['settingConfig.categoryAudio', 'Settings: Audio'],
        ['settingConfig.categoryDisplay', 'Settings: Display'],
        ['settingConfig.categoryPersonalization', 'Settings: Personalization'],
        ['settingConfig.categoryFilesStorage', 'Settings: Files & Storage'],
        ['settingConfig.categorySystem', 'Settings: System'],
        ['settingConfig.headphoneGainLow', 'Headphone gain (Low)'],
        ['settingConfig.headphoneGainStandard', 'Headphone gain (Standard)'],
        ['settingConfig.headphoneGainHigh', 'Headphone gain (High)'],
        ['settingConfig.headphoneGainMaximum', 'Headphone gain (Maximum)'],
        ['settingConfig.speakerOn', 'Speaker (On)'],
        ['settingConfig.speakerOff', 'Speaker (Off)'],
        ['settingConfig.wheelSensitivityLow', 'Click wheel sensitivity (Low)'],
        ['settingConfig.wheelSensitivityStandard', 'Click wheel sensitivity (Standard)'],
        ['settingConfig.wheelSensitivityHigh', 'Click wheel sensitivity (High)'],
        ['settingConfig.wheelVolumeOn', 'Click wheel volume (On)'],
        ['settingConfig.wheelVolumeOff', 'Click wheel volume (Off)']
    ];

    function assetFirmwareHint(asset) {
        if (!asset || !asset.path) return null;
        var p = String(asset.path);
        if (p === 'homePageConfig.shuffleQuick') {
            return {
                badge: 'Legacy · Y1 ≤2.1.9',
                tone: 'legacy',
                note: 'Shown on the Home menu in Y1 1.7.6–2.1.9; removed from the Home menu in Y1 2.8.2 (kept in config.json for backward compatibility).'
            };
        }
        if (p === 'homePageConfig.ebook') {
            return {
                badge: 'Y1 2.8.2+ & Y2',
                tone: 'info',
                note: 'E-Book was added to the Home menu in Y1 firmware 2.8.2 and is included on all later Y1 and Y2 builds.'
            };
        }
        if (p === 'homePageConfig.calendar' || p === 'homePageConfig.calculator') {
            return {
                badge: 'Unimplemented',
                tone: 'unimplemented',
                note: 'Present in Y1 2.8.2+ and Y2 firmware config behind an unshipped feature flag; hidden on stock menus unless enabled in custom builds.'
            };
        }
        if (p === 'homePageConfig.fileManager') {
            return {
                badge: 'Y2 3.1.7+',
                tone: 'y2',
                note: 'Introduced in Innioasis Y2 3.1.7. Required for full Y2 support in the gallery; safely ignored by Y1 players.'
            };
        }
        if (p === 'homePageConfig.bluetooth') {
            return {
                badge: 'Y1 Home · Y2 Settings',
                tone: 'dual',
                note: 'Y1 draws this on Home; Y2 draws it in Settings. Leave the Y2 Settings slot blank to use this artwork on both players.'
            };
        }
        if (p === 'settingConfig.bluetooth') {
            return {
                badge: 'Y2 Settings',
                tone: 'y2',
                note: 'A website-only companion slot. The player reads only homePageConfig.bluetooth, so a Y2 export writes this artwork into that key and Y1 keeps the Home icon.'
            };
        }
        if (p === 'settingConfig.launcher') {
            return {
                badge: 'Y1 2.8.2+ · Unified',
                tone: 'info',
                note: 'Launcher icon shown in Y1 Settings. Unified keeps the row so this slot is available; exact Y2 menus do not draw it.'
            };
        }
        if (p === 'settingConfig.shutdown') {
            return {
                badge: 'Y1 1.7.6–3.1.2',
                tone: 'legacy',
                note: 'Root Settings row on Y1 builds. Y2 3.2.0+ uses categorized Settings with Timed shutdown under System.'
            };
        }
        if (/^settingConfig\.category/.test(p)) {
            return {
                badge: 'Y2 3.2.0+',
                tone: 'y2',
                note: 'Category icon for Y2 3.2.0+ categorized Settings. Leave blank to use the stock Y2 icon; ignored by Y1.'
            };
        }
        if (/^settingConfig\.(headphoneGain|speaker|wheelSensitivity|wheelVolume)/.test(p)) {
            return {
                badge: 'Y2 3.2.0+',
                tone: 'y2',
                note: 'Y2-only Settings icon introduced in Y2 3.2.0+. Leave blank to use the stock Y2 icon; ignored by Y1.'
            };
        }
        if (
            p === 'itemConfig.itemSelectedBackground' &&
            ((state.config && state.config.itemConfig && state.config.itemConfig.itemSelectedBackgroundIs9Patch) ||
                /\.9\.png$/i.test(String(asset.value || '')))
        ) {
            return {
                badge: '9-Patch · Y2',
                tone: 'y2',
                note: 'Rendered as an Android 9-patch (.9.png) on Y2 so corners stay sharp at any row width.'
            };
        }
        return null;
    }

    function assetSection(topKey) {
        if (SECTION_LABELS[topKey]) return SECTION_LABELS[topKey];
        var text = String(topKey || '').replace(/Config$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2');
        return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Theme assets';
    }

    function assetLabel(key, path) {
        if (path === 'homePageConfig.bluetooth') return 'Bluetooth - Y1 Home';
        if (path === 'settingConfig.bluetooth') return 'Bluetooth - Y2 Settings';
        if (LABELS[key]) return LABELS[key];
        var text = String(key || '')
            .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
            .replace(/[_-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        if (!text) text = fileName(path) || 'Asset';
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function isThemeAssetValue(value) {
        var text = String(value || '').trim();
        if (!text || /^(https?:|data:|blob:)/i.test(text)) return false;
        return /\.(png|jpe?g|gif|webp|bmp|svg|ttf|otf|woff2?)$/i.test(text);
    }

    function assetKind(path, value) {
        if (/fontFamily$/i.test(path) || /\.(ttf|otf|woff2?)$/i.test(value)) return 'font';
        return 'image';
    }

    function assetTargetSize(path) {
        var key = String(path || '');
        if (/fontFamily$/i.test(key)) return null;
        if (key.indexOf('homePageConfig.') === 0) return { width: 166, height: 166, fit: 'contain-pad' };
        /* Solar decodes config icons at a 292px maximum side. */
        if (key.indexOf('solarConfig.') === 0) return { width: 292, height: 292, fit: 'contain-pad' };
        if (key === 'settingConfig.settingMask') return { width: 480, height: 360, fit: 'contain-pad' };
        if (key.indexOf('settingConfig.') === 0) return { width: 146, height: 146, fit: 'contain-pad' };
        if (
            key === 'itemConfig.itemBackground' ||
            key === 'itemConfig.itemSelectedBackground' ||
            key === 'menuConfig.menuItemBackground' ||
            key === 'menuConfig.menuItemSelectedBackground'
        ) {
            return { width: 640, height: 91, fit: 'contain-down' };
        }
        if (
            key === 'dialogConfig.dialogOptionBackground' ||
            key === 'dialogConfig.dialogOptionSelectedBackground'
        ) {
            return { width: 160, height: 56, fit: 'contain-down' };
        }
        if (key === 'dialogConfig.dialogBackground') {
            return { width: 380, height: 220, fit: 'contain-down' };
        }
        if (key === 'desktopMask') {
            return { width: 480, height: 360, fit: 'contain-pad' };
        }
        if (
            key === 'desktopWallpaper' ||
            key === 'globalWallpaper' ||
            key === 'themeWallpaper' ||
            key === 'themeCover' ||
            /(?:bootLogo|shutdownLogo|nowPlayingBackground|backgroundImage|menuBackground)$/i.test(key)
        ) {
            return { width: 480, height: 360, fit: 'cover' };
        }
        if (/(?:nowPlayingAlbumArt|albumArtDefault)$/i.test(key)) {
            return { width: 200, height: 200, fit: 'contain-pad' };
        }
        if (/scrollbarThumb$/i.test(key)) {
            return { width: 12, height: 64, fit: 'contain-down' };
        }
        if (/^statusConfig\.battery/i.test(key)) {
            return { width: 64, height: 32, fit: 'contain-down' };
        }
        if (key.indexOf('statusConfig.') === 0) {
            return { width: 64, height: 64, fit: 'contain-pad' };
        }
        if (key === 'itemConfig.itemRightArrow') {
            return { width: 64, height: 64, fit: 'contain-down' };
        }
        if (key.indexOf('fileConfig.') === 0) return { width: 166, height: 166, fit: 'contain-pad' };
        return null;
    }

    function solarCatalogAssetSlots() {
        var slots = [];
        var seen = Object.create(null);
        SOLAR_ICON_CATALOG.forEach(function (group) {
            group.labels.forEach(function (label) {
                var key = solarIconKeyFor(group.prefix, label);
                if (!key || seen[key.toLowerCase()]) return;
                seen[key.toLowerCase()] = true;
                slots.push(['solarConfig.' + key, 'Solar: ' + label + ' icon']);
            });
        });
        return slots;
    }

    function recommendedBlankSize(asset) {
        var target = asset ? assetTargetSize(asset.path) : null;
        return target || { width: 480, height: 360 };
    }

    function assetDownloadFileName(asset, isBlank) {
        if (!asset) return 'asset.png';
        if (!isBlank && asset.value && !isPlaceholderValue(asset.value)) {
            var existing = fileName(asset.value);
            if (existing) return existing;
        }
        var leaf = String(asset.path || asset.label || 'asset')
            .split('.')
            .filter(Boolean)
            .slice(-2)
            .join('_')
            .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '_')
            .replace(/^_+|_+$/g, '') || 'asset';
        var ext = asset.kind === 'font' ? 'ttf' : 'png';
        return leaf + '.' + ext;
    }

    function createBlankTransparentPng(width, height) {
        var w = Math.max(1, Math.round(Number(width) || 320));
        var h = Math.max(1, Math.round(Number(height) || 240));
        return new Promise(function (resolve, reject) {
            var canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            var ctx = canvas.getContext('2d');
            if (!ctx) {
                reject(new Error('Could not create transparent canvas.'));
                return;
            }
            ctx.clearRect(0, 0, w, h);
            canvas.toBlob(function (blob) {
                if (blob) resolve(blob);
                else reject(new Error('Could not encode transparent PNG.'));
            }, 'image/png');
        });
    }

    function downloadAsset(assetId) {
        var asset = state.assetById[assetId];
        if (!asset) return;
        var isBlankImage =
            asset.kind === 'image' &&
            (asset.placeholder ||
                asset.empty ||
                asset.missingFile ||
                asset.localMissing ||
                isPlaceholderValue(asset.value));
        if (isBlankImage) {
            var size = recommendedBlankSize(asset);
            var blankName = assetDownloadFileName(asset, true);
            createBlankTransparentPng(size.width, size.height)
                .then(function (blob) {
                    var file = new File([blob], blankName, { type: 'image/png' });
                    downloadBlob(file);
                    toast('Saved blank ' + size.width + '×' + size.height + ' transparent PNG (' + blankName + ').');
                })
                .catch(function (err) {
                    toast((err && err.message) || 'Could not generate a blank PNG for that asset.');
                });
            return;
        }
        var outName = assetDownloadFileName(asset, false);
        blobForAssetValue(asset.value)
            .then(function (blob) {
                var mime =
                    (blob && blob.type && blob.type !== 'application/octet-stream' && blob.type) ||
                    (asset.kind === 'font' ? 'font/ttf' : 'image/png');
                var file = new File([blob], outName, { type: mime });
                downloadBlob(file);
                toast('Saved ' + outName + ' to your ' + (saveTarget.device || 'device') + '.');
            })
            .catch(function (err) {
                if (asset.kind === 'image') {
                    var fallbackSize = recommendedBlankSize(asset);
                    var fallbackName = assetDownloadFileName(asset, true);
                    createBlankTransparentPng(fallbackSize.width, fallbackSize.height)
                        .then(function (blob) {
                            downloadBlob(new File([blob], fallbackName, { type: 'image/png' }));
                            toast(
                                'Saved blank ' +
                                    fallbackSize.width +
                                    '×' +
                                    fallbackSize.height +
                                    ' transparent PNG (' +
                                    fallbackName +
                                    ').'
                            );
                        })
                        .catch(function () {
                            toast((err && err.message) || 'Could not save that asset.');
                        });
                    return;
                }
                toast((err && err.message) || 'Could not save that asset.');
            });
    }

    function assetSizeLabel(asset) {
        if (!asset || asset.kind === 'font') return 'Font file';
        var target = assetTargetSize(asset.path);
        return target ? target.width + ' × ' + target.height : 'Source size';
    }

    function isAssetKeyUsedElsewhere(candidateKey, ignorePath) {
        if (!candidateKey) return false;
        if (state.assetOverrides && state.assetOverrides[candidateKey]) {
            var usedByOther = (state.assets || []).some(function (item) {
                return item.path !== ignorePath && localKey('', item.value) === candidateKey;
            });
            if (usedByOther) return true;
        }
        return (state.assets || []).some(function (item) {
            return item.path !== ignorePath && localKey('', item.value) === candidateKey;
        });
    }

    function defaultAssetFileName(asset, file) {
        var rawName = fileName((file && file.name) || '');
        var extMatch = /\.([a-z0-9]+)$/i.exec(rawName);
        var rawExt = extMatch ? extMatch[1].toLowerCase() : '';
        var base = 'asset';
        if (asset.path === 'fileConfig.folderIcon') base = 'folder';
        else if (asset.path === 'fileConfig.musicIcon') base = 'music_file';
        else base = rawName.replace(/\.[^.]+$/, '') || 'asset';
        var ext;
        if (asset.kind === 'font') {
            ext = /^(ttf|otf|woff2?)$/.test(rawExt) ? rawExt : 'ttf';
        } else {
            var type = String((file && file.type) || '').toLowerCase();
            ext =
                type.indexOf('jpeg') !== -1 || rawExt === 'jpg' || rawExt === 'jpeg'
                    ? 'jpg'
                    : type.indexOf('webp') !== -1 || rawExt === 'webp'
                      ? 'webp'
                      : type.indexOf('gif') !== -1 || rawExt === 'gif'
                        ? 'gif'
                        : 'png';
        }
        var candidate = base + '.' + ext;
        if (
            isPlaceholderValue(candidate) ||
            /^clipboard-image$/i.test(base) ||
            isAssetKeyUsedElsewhere(localKey('', candidate), asset.path)
        ) {
            var slotSlug = String(asset.path || 'asset')
                .replace(/[^\w.-]+/g, '_')
                .replace(/^_+|_+$/g, '');
            candidate = (slotSlug || 'asset') + '.' + ext;
        }
        return candidate;
    }

    function resizeImageFile(file, target) {
        if (!target || !/^image\//i.test(file.type || '') || /gif/i.test(file.type || '')) {
            return Promise.resolve(file);
        }
        if (/\.9\.png$/i.test(file.name || '')) {
            return Promise.resolve(file);
        }
        var fit = target.fit || 'contain-down';
        return new Promise(function (resolve) {
            var url = URL.createObjectURL(file);
            var image = new Image();
            image.onload = function () {
                URL.revokeObjectURL(url);
                var width = image.naturalWidth || image.width;
                var height = image.naturalHeight || image.height;
                if (!width || !height) {
                    resolve(file);
                    return;
                }
                var isSvg = /svg/i.test(file.type || '') || /\.svg$/i.test(file.name || '');
                if (fit === 'contain-down') {
                    if (!isSvg && width <= target.width && height <= target.height) {
                        resolve(file);
                        return;
                    }
                    var downScale = Math.min(target.width / width, target.height / height, isSvg ? Infinity : 1);
                    var nextW = Math.max(1, Math.round(width * downScale));
                    var nextH = Math.max(1, Math.round(height * downScale));
                    var downCanvas = document.createElement('canvas');
                    downCanvas.width = nextW;
                    downCanvas.height = nextH;
                    var downCtx = downCanvas.getContext('2d');
                    if (!downCtx) {
                        resolve(file);
                        return;
                    }
                    downCtx.imageSmoothingEnabled = true;
                    downCtx.imageSmoothingQuality = 'high';
                    downCtx.drawImage(image, 0, 0, nextW, nextH);
                    downCanvas.toBlob(function (blob) {
                        if (!blob) {
                            resolve(file);
                            return;
                        }
                        resolve(
                            new File([blob], fileName(file.name || '').replace(/\.[^.]+$/, '') + '.png', {
                                type: 'image/png'
                            })
                        );
                    }, 'image/png');
                    return;
                }

                /* Already matches exact target pixel dimensions (e.g. edited from a
                   downloaded template) — preserve intentional placement untouched. */
                if (!isSvg && width === target.width && height === target.height) {
                    resolve(file);
                    return;
                }

                var canvas = document.createElement('canvas');
                canvas.width = target.width;
                canvas.height = target.height;
                var context = canvas.getContext('2d');
                if (!context) {
                    resolve(file);
                    return;
                }
                context.clearRect(0, 0, target.width, target.height);
                context.imageSmoothingEnabled = true;
                context.imageSmoothingQuality = 'high';

                var scale =
                    fit === 'cover'
                        ? Math.max(target.width / width, target.height / height)
                        : Math.min(target.width / width, target.height / height);
                var drawW = Math.max(1, Math.round(width * scale));
                var drawH = Math.max(1, Math.round(height * scale));
                var dx = Math.round((target.width - drawW) / 2);
                var dy = Math.round((target.height - drawH) / 2);
                context.drawImage(image, dx, dy, drawW, drawH);

                canvas.toBlob(
                    function (blob) {
                        if (!blob) {
                            resolve(file);
                            return;
                        }
                        resolve(
                            new File([blob], fileName(file.name || '').replace(/\.[^.]+$/, '') + '.png', {
                                type: 'image/png'
                            })
                        );
                    },
                    'image/png'
                );
            };
            image.onerror = function () {
                URL.revokeObjectURL(url);
                resolve(file);
            };
            image.src = url;
        });
    }

    function collectAssetDefinitions(config) {
        var defs = [];
        function walk(node, path, topKey) {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) {
                var arrayKey = String(path || '').split('.').pop();
                node.forEach(function (value, index) {
                    var childPath = path + '.' + index;
                    /* Arrays of filenames (battery levels, charging levels) are
                       assets in their own right. Without this branch the status
                       bar drew a battery the tray had no row for, so clicking it
                       selected nothing. */
                    if (typeof value === 'string') {
                        if (!isThemeAssetValue(value)) return;
                        defs.push({
                            path: childPath,
                            value: value.trim(),
                            section: assetSection(topKey || arrayKey),
                            label: assetLabel(arrayKey, childPath) + ' ' + (index + 1),
                            kind: assetKind(childPath, value)
                        });
                        return;
                    }
                    walk(value, childPath, topKey);
                });
                return;
            }
            Object.keys(node).forEach(function (key) {
                var value = node[key];
                var childPath = path ? path + '.' + key : key;
                if (typeof value === 'string') {
                    if (!isThemeAssetValue(value)) return;
                    defs.push({
                        path: childPath,
                        value: value.trim(),
                        section: assetSection(topKey || key),
                        label: assetLabel(key, childPath),
                        kind: assetKind(childPath, value)
                    });
                    return;
                }
                walk(value, childPath, topKey || key);
            });
        }
        walk(config, '', '');
        var known = Object.create(null);
        defs.forEach(function (def) {
            known[def.path] = true;
        });
        /* The launcher always draws a File manager row, so its slot has to be
           editable even in a theme that never shipped art for it. Also expose
           all 17 Y2 3.2.0+ Settings category/hardware slots as optional blank
           slots (omitted from exported config.json if left blank so Y2 draws
           its native icons and Y1 ignores them cleanly). */
        [
            ['fileConfig.folderIcon', 'Folder icon'],
            ['fileConfig.musicIcon', 'Music file icon'],
            ['homePageConfig.fileManager', 'File manager icon'],
            ['homePageConfig.bluetooth', 'Bluetooth - Y1 Home'],
            ['settingConfig.bluetooth', 'Bluetooth - Y2 Settings']
        ]
            .concat(solarCatalogAssetSlots())
            .concat(Y2_OPTIONAL_SETTING_SLOTS)
            .forEach(function (optional) {
                if (known[optional[0]]) return;
                defs.push({
                    path: optional[0],
                    value: String(readPath(config || {}, optional[0]) || '').trim(),
                    section: assetSection(optional[0].split('.')[0]),
                    label: optional[1],
                    kind: 'image'
                });
            });
        /* Solar's Wi-Fi status glyph is a three-frame array. It reads
           solarConfig.wifi first and statusConfig.wifi second, so both arrays
           are exposed as optional slots; a Solar theme can fill either key. */
        [
            ['solarConfig.wifi', 'Solar: Wi-Fi signal'],
            ['statusConfig.wifi', 'Wi-Fi signal']
        ].forEach(function (optional) {
            var base = optional[0];
            var values = readPath(config || {}, base);
            for (var wi = 0; wi < 3; wi += 1) {
                var wifiPath = base + '.' + wi;
                if (known[wifiPath]) continue;
                defs.push({
                    path: wifiPath,
                    value: Array.isArray(values) && typeof values[wi] === 'string' ? values[wi].trim() : '',
                    section: assetSection(base.split('.')[0]),
                    label: optional[1] + ' ' + (wi + 1) + ' of 3 (' + ['weak', 'medium', 'strong'][wi] + ')',
                    kind: 'image'
                });
            }
        });
        /* Item chrome: always expose Item selected background, Item background,
           and Item right arrow so clicking left-side menu text or right-side
           icons can always focus and suggest them even on minimal configs. */
        [
            ['itemConfig.itemSelectedBackground', 'Item selected background', true],
            ['itemConfig.itemBackground', 'Item background', true],
            ['itemConfig.itemRightArrow', 'Item right arrow', true],
            ['menuConfig.menuItemBackground', 'Menu item background', false],
            ['menuConfig.menuItemSelectedBackground', 'Selected menu item background', false],
            ['dialogConfig.dialogOptionBackground', 'Dialog option background', true],
            ['dialogConfig.dialogOptionSelectedBackground', 'Selected dialog option background', true]
        ].forEach(function (optional) {
            if (known[optional[0]]) return;
            var declared = readPath(config || {}, optional[0]);
            if (!optional[2] && typeof declared !== 'string') return;
            defs.push({
                path: optional[0],
                value: typeof declared === 'string' ? declared.trim() : '',
                section: assetSection(optional[0].split('.')[0]),
                label: optional[1],
                kind: 'image'
            });
        });
        return defs;
    }

    function resolveStoredAssetUrl(value) {
        if (!value) return '';
        var key = localKey('', value);
        var override = state.assetOverrides[key];
        if (override && override.url) return override.url;
        if (state.sourceType === 'local') return state.localMap ? state.localMap[key] || '' : '';
        if (state.sourceType === 'gallery' && state.folder) return galleryFileUrl(galleryContentFolder(), value);
        return '';
    }

    /* —— Blank slots ——————————————————————————————————————————————
       When a theme leaves an asset out, the player draws its own icon there.
       Every slot the fully utilised reference theme (Melody Munchkin) fills a
       config.json line for therefore gets a line pointing at one shared
       transparent.png placeholder: the device keeps the gap, and the tray
       reads "Blank" instead of a filename or "No file".
       Core home-menu keys are deliberately excluded: adding one would add a row
       to the theme's home screen, so only the four the gallery has always
       backfilled are listed. */
    var PLACEHOLDER_FILE = 'transparent.png';
    /* 1x1 RGBA, every channel zero. The widely copied "transparent" snippet is
       actually an opaque red pixel, which is what blank slots used to render. */
    var PLACEHOLDER_PNG_BASE64 =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII=';

    /* Slots where an omitted key is the design: the player draws its own
       artwork. Never write transparent.png there, because that counts as
       artwork and suppresses the system default (an invisible dialog button).
       Keep in sync with scripts/backfill_legacy_os_keys.py and
       theme-packaging.js. */
    var SYSTEM_FALLBACK_SLOTS = {
        'dialogConfig.dialogOptionBackground': true,
        'dialogConfig.dialogOptionSelectedBackground': true
    };

    var BLANK_SLOT_PATHS = [
        'desktopWallpaper',
        'globalWallpaper',
        'desktopMask',
        'itemConfig.itemBackground',
        'itemConfig.itemSelectedBackground',
        'itemConfig.itemRightArrow',
        'menuConfig.menuItemBackground',
        'menuConfig.menuItemSelectedBackground',
        'homePageConfig.ebook',
        'homePageConfig.calendar',
        'homePageConfig.calculator',
        'homePageConfig.fileManager',
        'fileConfig.folderIcon',
        'fileConfig.musicIcon',
        'settingConfig.settingMask',
        'settingConfig.shutdown',
        'settingConfig.timedShutdown_off',
        'settingConfig.timedShutdown_10',
        'settingConfig.timedShutdown_20',
        'settingConfig.timedShutdown_30',
        'settingConfig.timedShutdown_60',
        'settingConfig.timedShutdown_90',
        'settingConfig.timedShutdown_120',
        'settingConfig.shuffleOn',
        'settingConfig.shuffleOff',
        'settingConfig.repeatOff',
        'settingConfig.repeatAll',
        'settingConfig.repeatOne',
        'settingConfig.equalizer_normal',
        'settingConfig.equalizer_classical',
        'settingConfig.equalizer_dance',
        'settingConfig.equalizer_flat',
        'settingConfig.equalizer_folk',
        'settingConfig.equalizer_heavymetal',
        'settingConfig.equalizer_hiphop',
        'settingConfig.equalizer_jazz',
        'settingConfig.equalizer_pop',
        'settingConfig.equalizer_rock',
        'settingConfig.keyLockOn',
        'settingConfig.keyLockOff',
        'settingConfig.keyToneOn',
        'settingConfig.keyToneOff',
        'settingConfig.keyVibrationOn',
        'settingConfig.keyVibrationOff',
        'settingConfig.wallpaper',
        'settingConfig.backlight_10',
        'settingConfig.backlight_15',
        'settingConfig.backlight_30',
        'settingConfig.backlight_45',
        'settingConfig.backlight_60',
        'settingConfig.backlight_120',
        'settingConfig.backlight_300',
        'settingConfig.backlight_always',
        'settingConfig.brightness',
        'settingConfig.displayBatteryOn',
        'settingConfig.displayBatteryOff',
        'settingConfig.dateTime',
        'settingConfig.language',
        'settingConfig.launcher',
        'settingConfig.factoryReset',
        'settingConfig.clearCache',
        'settingConfig.theme',
        'settingConfig.fileExtensionOn',
        'settingConfig.fileExtensionOff',
        'statusConfig.playing',
        'statusConfig.audiobookPlaying',
        'statusConfig.pause',
        'statusConfig.fmPlaying',
        'statusConfig.stop',
        'statusConfig.blConnected',
        'statusConfig.blConnecting',
        'statusConfig.blDisconnected',
        'statusConfig.headsetWithMic',
        'statusConfig.headsetWithoutMic'
    ];

    var BLANK_SLOT_ARRAYS = {
        'statusConfig.battery': 4,
        'statusConfig.batteryCharging': 4
    };

    function isPlaceholderValue(value) {
        return fileName(String(value || '')).toLowerCase() === PLACEHOLDER_FILE;
    }

    function isLegacyBackfillPlaceholder(value) {
        return fileName(String(value || '')).toLowerCase() === 'backfill.png';
    }

    function isSystemFallbackSlot(path) {
        return !!SYSTEM_FALLBACK_SLOTS[path];
    }

    /* Older ingest runs wrote transparent.png into the dialog option slots,
       which hides the player's own button. Loading and exporting both call
       this so those packages are repaired instead of copied forward. */
    function dropSystemFallbackPlaceholders(config, opts) {
        if (!config || typeof config !== 'object') return false;
        var useMissing = !opts || opts.useMissing !== false;
        var changed = false;
        Object.keys(SYSTEM_FALLBACK_SLOTS).forEach(function (path) {
            var value = readPath(config, path);
            if (typeof value !== 'string') return;
            var asset = state.assetById && state.assetById[path];
            var missing =
                useMissing &&
                ((state.missingAssetValues && state.missingAssetValues[path]) ||
                    (asset && (asset.missing || asset.localMissing)));
            if (!value.trim() || isPlaceholderValue(value) || isLegacyBackfillPlaceholder(value) || !!missing) {
                deletePath(config, path);
                if (state.missingAssetValues) delete state.missingAssetValues[path];
                if (state.missingAssetPaths) delete state.missingAssetPaths[path];
                changed = true;
            }
        });
        var dialog = config.dialogConfig;
        if (dialog && typeof dialog === 'object' && !Array.isArray(dialog) && !Object.keys(dialog).length) {
            delete config.dialogConfig;
            changed = true;
        }
        return changed;
    }

    function configUsesPlaceholder(config) {
        var values = collectConfigAssetValues(config || {});
        for (var i = 0; i < values.length; i += 1) {
            if (isPlaceholderValue(values[i])) return true;
        }
        return false;
    }

    function decodeBase64Png(base64) {
        var binary = '';
        try {
            binary = window.atob(base64);
        } catch (e) {
            binary = '';
        }
        var bytes = new Uint8Array(binary.length);
        for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        return bytes;
    }

    /* A fresh canvas is fully transparent, so let the browser encode the
       placeholder: no hand-copied sprite can be red instead of clear. */
    function placeholderBlob() {
        try {
            var canvas = document.createElement('canvas');
            canvas.width = 1;
            canvas.height = 1;
            var dataUrl = canvas.toDataURL('image/png');
            var encoded = String(dataUrl).split(',')[1] || '';
            var bytes = decodeBase64Png(encoded);
            if (bytes.length) return new Blob([bytes], { type: 'image/png' });
        } catch (e) {}
        return new Blob([decodeBase64Png(PLACEHOLDER_PNG_BASE64)], { type: 'image/png' });
    }

    /* One file backs every blank slot, exactly like the themes on disk: the
       package ships a single transparent.png and each config line points at it. */
    function ensurePlaceholderAsset() {
        var existing = state.assetOverrides[PLACEHOLDER_FILE];
        if (existing && existing.placeholder) return existing;
        if (existing && existing.url) revokeAssetUrl(existing.url);
        var blob = placeholderBlob();
        var url = URL.createObjectURL(blob);
        state.assetUrls.push(url);
        var entry = {
            blob: blob,
            url: url,
            name: PLACEHOLDER_FILE,
            size: blob.size,
            type: 'image/png',
            placeholder: true
        };
        state.assetOverrides[PLACEHOLDER_FILE] = entry;
        if (state.sourceType === 'local') {
            if (!state.localFileMap[PLACEHOLDER_FILE]) {
                state.localFileMap[PLACEHOLDER_FILE] = blob;
                state.localFiles.push({ path: PLACEHOLDER_FILE, blob: blob });
            }
            if (!state.localMap[PLACEHOLDER_FILE]) state.localMap[PLACEHOLDER_FILE] = url;
        }
        return entry;
    }

    function fillBlankSlots(config) {
        if (!config || typeof config !== 'object') return false;
        var changed = false;
        BLANK_SLOT_PATHS.forEach(function (path) {
            var current = readPath(config, path);
            if (typeof current !== 'string' || !current.trim()) {
                writePath(config, path, PLACEHOLDER_FILE);
                changed = true;
            }
        });
        Object.keys(BLANK_SLOT_ARRAYS).forEach(function (path) {
            var arity = BLANK_SLOT_ARRAYS[path];
            var current = readPath(config, path);
            var next = [];
            for (var i = 0; i < arity; i += 1) {
                var item = Array.isArray(current) ? current[i] : '';
                next.push(typeof item === 'string' && item.trim() ? item : PLACEHOLDER_FILE);
            }
            if (!Array.isArray(current) || current.length !== arity || next.join('\u0000') !== current.join('\u0000')) {
                writePath(config, path, next);
                changed = true;
            }
        });
        return changed;
    }

    function applyBlankSlots(config) {
        var changed = dropSystemFallbackPlaceholders(config);
        if (fillBlankSlots(config)) changed = true;
        if (blankUnresolvedFileManager(config)) changed = true;
        /* Only create the shared file when a remaining line actually names it;
           a dropped dialog placeholder must not leave an unused asset behind. */
        if (configUsesPlaceholder(config)) ensurePlaceholderAsset();
        return changed;
    }

    /* A File Manager line that points at a file this package does not ship is
       the same gap as a missing line: the launcher would fall back to its own
       glyph. Point it at the shared placeholder so the slot stays blank and the
       package never references a file it cannot deliver. */
    function blankUnresolvedFileManager(config) {
        if (!config || typeof config !== 'object') return false;
        var path = 'homePageConfig.fileManager';
        var missing = state.missingAssetValues && state.missingAssetValues[path];
        var current = readPath(config, path);
        if (!missing && !(typeof current === 'string' && current.trim())) return false;
        if (!missing) return false;
        writePath(config, path, PLACEHOLDER_FILE);
        delete state.missingAssetValues[path];
        delete state.missingAssetPaths[path];
        return true;
    }

    function rebuildAssets(opts) {
        opts = opts || {};
        var defs = collectAssetDefinitions(state.config || {});
        state.assetById = Object.create(null);
        state.assets = defs.map(function (def, index) {
            var baseValue = readPath(state.configBase || {}, def.path);
            var key = localKey('', def.value);
            var override = state.assetOverrides[key];
            var placeholderOverride = !!(override && override.placeholder);
            var localMissing = false;
            if (state.sourceType === 'local' && def.value && !override) {
                localMissing = !(state.localFileMap && state.localFileMap[key]);
            }
            var missingValue = state.missingAssetValues[def.path] || '';
            var asset = {
                id: def.path,
                path: def.path,
                value: def.value,
                missingFile: !!missingValue,
                missingValue: missingValue,
                label: def.label,
                section: def.section,
                kind: def.kind,
                url: resolveStoredAssetUrl(def.value),
                override: override || null,
                missing: localMissing,
                localMissing: localMissing,
                placeholder: placeholderOverride || isPlaceholderValue(def.value),
                empty: !String(def.value || '').trim(),
                changed:
                    (!!override && !placeholderOverride) ||
                    String(baseValue || '') !== String(def.value || ''),
                order: index
            };
            state.assetById[asset.id] = asset;
            return asset;
        });
        var itemConfigOrder = {
            'itemConfig.itemSelectedBackground': 0,
            'itemConfig.itemBackground': 1,
            'itemConfig.itemRightArrow': 2
        };
        state.assets.sort(function (a, b) {
            if (a.section !== b.section) return a.section.localeCompare(b.section);
            var ao = Object.prototype.hasOwnProperty.call(itemConfigOrder, a.id) ? itemConfigOrder[a.id] : 99;
            var bo = Object.prototype.hasOwnProperty.call(itemConfigOrder, b.id) ? itemConfigOrder[b.id] : 99;
            if (ao !== bo) return ao - bo;
            return a.label.localeCompare(b.label);
        });
        if (state.selectedAssetId && !state.assetById[state.selectedAssetId]) {
            state.selectedAssetId = state.assets[0] ? state.assets[0].id : null;
        }
        if (!state.selectedAssetId && state.assets[0]) state.selectedAssetId = state.assets[0].id;
        syncOriginalityNotice();
        renderAssets(opts);
        renderColorEditor();
        renderStatusEditor();
        renderMaskEditor();
        /* Adding or binning the file manager icon changes which players the
           theme is listed for, so the badge follows the asset list. */
        refreshPlatformChip();
        syncY2FileManagerModal();
        if (themeShipsFileManager()) hideY2FileManagerToast();
    }

    /* —— Status bar states ——

       A theme ships four battery levels, a charging set and a handful of
       indicator icons. The legacy editor let people pick the state they were
       looking at; these chips do the same and jump straight to the artwork in
       the tray, which is where the blinking cursor usually ends up. */

    var STATUS_STATES = [
        { path: 'statusConfig.battery.0', label: 'Battery 1 of 4', state: { batteryLevel: 0, isCharging: false } },
        { path: 'statusConfig.battery.1', label: 'Battery 2 of 4', state: { batteryLevel: 1, isCharging: false } },
        { path: 'statusConfig.battery.2', label: 'Battery 3 of 4', state: { batteryLevel: 2, isCharging: false } },
        { path: 'statusConfig.battery.3', label: 'Battery full', state: { batteryLevel: 3, isCharging: false } },
        { path: 'statusConfig.batteryCharging.0', label: 'Charging, low', state: { batteryLevel: 0, isCharging: true } },
        { path: 'statusConfig.batteryCharging.3', label: 'Charging, full', state: { batteryLevel: 3, isCharging: true } },
        { path: 'statusConfig.blConnected', label: 'Bluetooth connected', state: { bluetoothState: 'connected' } },
        { path: 'statusConfig.blConnecting', label: 'Bluetooth connecting', state: { bluetoothState: 'connecting' } },
        { path: 'statusConfig.blDisconnected', label: 'Bluetooth off', state: { bluetoothState: 'disconnected' } },
        { path: 'solarConfig.wifi.0', label: 'Wi-Fi weak', state: { wifiState: '0' } },
        { path: 'solarConfig.wifi.1', label: 'Wi-Fi medium', state: { wifiState: '1' } },
        { path: 'solarConfig.wifi.2', label: 'Wi-Fi strong', state: { wifiState: '2' } },
        { path: 'statusConfig.headsetWithMic', label: 'Headset, with mic', state: { headsetState: 'withMic' } },
        { path: 'statusConfig.headsetWithoutMic', label: 'Headset, no mic', state: { headsetState: 'withoutMic' } },
        { path: 'statusConfig.playing', label: 'Playing', state: { playState: 'playing' } },
        { path: 'statusConfig.pause', label: 'Paused', state: { playState: 'pause' } },
        { path: 'statusConfig.stop', label: 'Stopped', state: { playState: 'stop' } },
        { path: 'statusConfig.fmPlaying', label: 'Radio playing', state: { playState: 'fmPlaying' } },
        { path: 'statusConfig.audiobookPlaying', label: 'Audiobook playing', state: { playState: 'audiobookPlaying' } }
    ];

    function statusEditorHost() {
        if (el.statusEditor) return el.statusEditor;
        var pane = document.getElementById('pane-edit');
        if (!pane) return null;
        var host = document.createElement('div');
        host.className = 'studio-status-editor';
        host.id = 'studio-status-editor';
        host.innerHTML =
            '<div class="studio-status-head">' +
            '<h3>Status bar</h3>' +
            '<p class="studio-hint">Choose what each group shows. Picking a state brings that icon into the preview; the name opens its artwork in the tray.</p>' +
            '</div>' +
            '<div class="studio-status-text studio-status-text--fixed">' +
            '<span>Status text</span>' +
            '<strong>White</strong>' +
            '<span class="studio-hint">Fixed: the player draws the status bar text in white and ignores other values.</span>' +
            '</div>' +
            '<div class="studio-status-chips" role="group" aria-label="Status bar states"></div>';
        var anchor = el.colorEditor && el.colorEditor.parentNode === pane ? el.colorEditor : pane.querySelector('.studio-pane-actions');
        if (anchor && anchor.parentNode === pane) pane.insertBefore(host, anchor);
        else pane.appendChild(host);
        el.statusEditor = host;
        return host;
    }

    function isY2DefaultLoaded() {
        return state.sourceType === 'gallery' && String(state.folder || '').trim().toLowerCase() === 'y2_default';
    }

    function activePreviewIsSolar() {
        var target = activePreviewTarget();
        return !!(
            target &&
            (target.solar === true ||
                target.id === 'solar' ||
                String(target.firmware || '').toLowerCase() === 'solar')
        );
    }

    function solarConfigObject(create) {
        var config = state.config;
        if (!config || typeof config !== 'object') return null;
        var solar = config.solarConfig;
        if (!solar || typeof solar !== 'object' || Array.isArray(solar)) {
            if (!create) return null;
            solar = {};
            config.solarConfig = solar;
        }
        return solar;
    }

    function solarConfigKey(solar, name) {
        if (!solar) return null;
        var wanted = String(name || '').toLowerCase();
        var keys = Object.keys(solar);
        for (var i = 0; i < keys.length; i += 1) {
            if (keys[i].toLowerCase() === wanted) return keys[i];
        }
        return null;
    }

    function solarValueOn(value) {
        if (value === true) return true;
        if (typeof value === 'number') return value !== 0;
        var text = String(value == null ? '' : value).trim().toLowerCase();
        return text === 'true' || text === '1' || text === 'on' || text === 'yes';
    }

    function solarStatusMatchEnabled(config) {
        var solar = config && config.solarConfig;
        if (!solar || typeof solar !== 'object' || Array.isArray(solar)) return false;
        var setKey = solarConfigKey(solar, 'setStatus_Bar_Match_Font');
        if (setKey) return solarValueOn(solar[setKey]);
        if (solarConfigKey(solar, 'disableStatus_Bar_Match_Font')) return false;
        return !!solarConfigKey(solar, 'enableStatus_Bar_Match_Font');
    }

    function solarArtworkMode(config) {
        var solar = config && config.solarConfig;
        if (!solar || typeof solar !== 'object' || Array.isArray(solar)) return 'theme';
        var lcdKey = solarConfigKey(solar, 'enableLCD_album_art');
        var threeKey = solarConfigKey(solar, 'enableNowPlaying3d_album_art');
        var twoKey = solarConfigKey(solar, 'disableNowPlaying3d_album_art');
        if (!lcdKey && !threeKey && !twoKey) return 'theme';
        /* Solar ignores both keys when a theme sets both and keeps the loaded
           preference, so show that as Theme default rather than claiming one. */
        if (lcdKey && (threeKey || twoKey)) return 'theme';
        if (lcdKey) return solarValueOn(solar[lcdKey]) ? 'lcd' : '2d';
        if (twoKey) return '2d';
        return solarValueOn(solar[threeKey]) ? '3d' : '2d';
    }

    function setSolarArtworkMode(mode) {
        if (mode !== 'theme' && mode !== 'lcd' && mode !== '2d' && mode !== '3d') mode = 'theme';
        ensureSolarPreviewTarget();
        var solar = solarConfigObject(true);
        if (!solar) return;
        [
            'enableLCD_album_art',
            'enableNowPlaying3d_album_art',
            'disableNowPlaying3d_album_art',
            'setArtwork_Perspective'
        ].forEach(
            function (name) {
                var key = solarConfigKey(solar, name);
                if (key) delete solar[key];
            }
        );
        /* One key at a time: Solar deliberately ignores a theme that sets both
           LCD and 3D album-art defaults. */
        if (mode === 'lcd') solar.enableLCD_album_art = true;
        else if (mode === '3d') solar.enableNowPlaying3d_album_art = true;
        else if (mode === '2d') solar.disableNowPlaying3d_album_art = true;
        markDirty();
        renderStatusEditor();
        scheduleColorPreview();
        toast(
            mode === 'lcd'
                ? 'Album artwork default: LCD pixel art.'
                : mode === '3d'
                  ? 'Album artwork default: 3D perspective.'
                  : mode === '2d'
                    ? 'Album artwork default: 2D flat.'
                    : 'Album artwork default cleared from this theme.'
        );
    }

    function setSolarStatusMatch(on) {
        ensureSolarPreviewTarget();
        var solar = solarConfigObject(true);
        if (!solar) return;
        ['enableStatus_Bar_Match_Font', 'disableStatus_Bar_Match_Font', 'setStatus_Bar_Match_Font'].forEach(
            function (name) {
                var key = solarConfigKey(solar, name);
                if (key) delete solar[key];
            }
        );
        /* Solar's enable/disable prefix is the state, so write the form that
           says what this theme wants instead of depending on a previous theme's
           saved preference. */
        if (on) solar.enableStatus_Bar_Match_Font = true;
        else solar.disableStatus_Bar_Match_Font = true;
        markDirty();
        renderStatusEditor();
        renderSolarFlags();
        renderFirmwareControl();
        scheduleColorPreview();
    }

    /* —— Solar-only theme controls ——

       Solar reads a dedicated solarConfig block. Y1, Y2 and Better-Y do not
       read any of these keys, so the same theme can carry Solar defaults
       without changing how it looks on those launchers. Keep this panel in
       the editor even when another target is selected: the flags belong to
       the theme, not to the preview target. */

    /* Solar derives icon keys from the English UI label, not from a fixed
       catalog: app{Name} for Home, settings{Name} for Settings and submenu
       parents. These are the shipped Solar 2026-11-26 labels; custom keys added
       in the form below are listed from config.json too, so a future build's
       row can be themed before Studio knows it. */
    var SOLAR_ICON_CATALOG = [
        {
            group: 'Home screen',
            prefix: 'app',
            labels: [
                'Now Playing',
                'Music',
                'E-Book',
                'Radio',
                'Settings',
                'PC Upload',
                'Podcasts',
                'Get Music',
                'Themes',
                'Videos',
                'Photos',
                'Audiobooks',
                'Apps',
                'Bluetooth',
                'Deezer',
                'YouTube Audio'
            ]
        },
        {
            group: 'Settings rows',
            prefix: 'settings',
            labels: [
                'Playback',
                'Flow',
                'Device',
                'Connections',
                'Library',
                'Appearance',
                'Media',
                'Reach',
                'Power',
                'Reset',
                'Update',
                'Report Issue',
                'Donations',
                'About'
            ]
        },
        {
            group: 'Settings submenus and rows',
            prefix: 'settings',
            labels: [
                'Equalizer',
                'Hearing Safety',
                'Preamp',
                'Reset flat',
                'A/B Compare',
                'Save preset to card',
                'Import preset',
                'Button Sound',
                'Button Vibrate',
                'Screen Timeout',
                'Language',
                'Brightness',
                'Storage info',
                'Date & Time',
                'Wi-Fi',
                'Wi-Fi Transfer',
                'Bluetooth',
                'Bluetooth pairing PIN',
                'USB',
                'Auto-Connect',
                'Enable Now',
                'Music library',
                'Auto Fetch Album Art',
                'Loop list scroll',
                'Navidrome server',
                'Plex server',
                'Jellyfin server',
                'Clear Art Cache',
                'Split featured artists',
                'Normalize album capitalization',
                'Guest artist browse',
                'Artist list',
                'Sort artists by',
                'Sort songs by',
                'Sort album tracks by',
                'Sort albums by',
                'Album owner subtitles',
                'Guest song subtitles',
                'Include Reach in library search',
                'Status bar & fonts',
                'Layout & motion',
                'Home Screen',
                'Now Playing',
                'Background source',
                'Themes',
                'FM Radio',
                'Radio',
                'Video',
                'Enable Stem features',
                'Stem Player API key (Lalal.ai)',
                'Stem Melody premix (experimental)',
                'Reach enabled',
                'Soulseek',
                'Deezer',
                'Shut Down',
                'Restart',
                'Auto Shut Down',
                'Turn Off Wi-Fi When Idle',
                'Solar config',
                'Stored Y1 themes',
                'MicroSD contents',
                'Caches',
                'Everything',
                'Continue',
                'Current Version',
                'Latest Version',
                'Releases',
                'Send device logs',
                'Report from Device',
                'Our Donors'
            ]
        },
        {
            /* Complete englishSettingsRowLabel set from Solar 2026-11-26
               RowKeys.labelResId(). Includes experiment, storage and remote
               rows that are not all in the compact guide groups above. */
            group: 'Every Solar settings row',
            prefix: 'settings',
            labels: [
                'Shuffle Mode',
                'Repeat Mode',
                'Equalizer',
                'Playback',
                'Button Sound',
                'Button Vibrate',
                'Hearing Safety',
                'Screen-Off Control',
                'Paint system apps with theme',
                'Theme',
                'Themes',
                'Status Bar Text',
                'Appearance',
                'Status bar & fonts',
                'Layout & motion',
                'Match Status Bar to Theme Font',
                'Match Now Playing to Theme',
                'Now Playing Backdrop',
                'Show Now Playing Info',
                'LCD album art',
                'Artwork perspective',
                '3D album art',
                'Screen Timeout',
                'Full Width Menus',
                'Menu Item Padding',
                'Infinite Scroll',
                'Menu Transitions',
                'Shut Down',
                'Restart',
                'Auto Shut Down',
                'Turn Off Wi\u2011Fi When Idle',
                'Device',
                'Library',
                'Media',
                'Power',
                'USB',
                'Auto-Connect',
                'Use Android USB dialog',
                'Enable Now',
                'Home launcher',
                'Use Solar',
                'Use JJ Launcher',
                'Use Stock (Innioasis)',
                'Reset',
                'Solar config',
                'Stored Y1 themes',
                'MicroSD contents',
                'Caches',
                'Flow Cache',
                'Stems',
                'Everything',
                'Continue',
                'Wi\u2011Fi Transfer',
                'Connections',
                'Wi-Fi',
                'Reach',
                'Soulseek',
                'Deezer',
                'Stem Player API key (Lalal.ai)',
                'Enable Stem features',
                'Stem Melody premix (experimental)',
                'Auto Fetch Album Art',
                'Music library',
                'Split featured artists',
                'Normalize album capitalization',
                'Guest artist browse',
                'Artist list',
                'Sort artists by',
                'Sort songs by',
                'Sort album tracks by',
                'Album owner subtitles',
                'Guest song subtitles',
                'Include Reach in library search',
                'Loop list scroll',
                'Server URL',
                'Username',
                'Password',
                'Test connection',
                'X-Plex-Token',
                'About',
                'Background diagnostic reports',
                'Report Issue',
                'Send device logs',
                'Donations',
                'Our Donors',
                'Debug and Experiments',
                'JJ Themes',
                'Wireless ADB',
                'Error Toasts',
                'Bluetooth (experiment)',
                'Radio / FM experiment',
                'YouTube',
                'Plex (experiment)',
                'Jellyfin (experiment)',
                'A5 Landscape mode (experiment)',
                'Portrait orientation (experiment)',
                'USB mass storage (Y2 experiment)',
                'Flow Mode',
                'OK \u2192 Library',
                'Theme Decoration',
                'No Reflections',
                'Xposed modules',
                'Apply selections and reboot',
                'Agent Developer Menu',
                'Install test APK',
                'Restart Solar',
                'Flow',
                'Flow experiments',
                'Multi-Track Albums',
                'App Version',
                'Update',
                'Bluetooth pairing PIN',
                'Brightness',
                'Storage info',
                'Use internal for new media',
                'Hold OK to sleep',
                'Menu buttons',
                'Screen orientation',
                'Primary storage',
                'MicroSD',
                'Internal Storage',
                'MicroSD format',
                'Background source',
                'Now Playing',
                'Blurred album artwork',
                'Clear Art Cache',
                'Date & Time',
                'Language',
                'Settings: Radio',
                'Settings: FM Radio',
                'Settings: Video',
                'Auto-detect FM region',
                'Buffer radio on SD card',
                'Sleep screen during playback',
                'Picture fit',
                'Home Screen',
                'Search',
                'Account',
                'Connection',
                'Regenerate auto account',
                'Hide results over 320 kbps',
                'Share library',
                'Enable Reach',
                'Enable Soulseek',
                'Allow messaging',
                'Find user',
                'Find other Reach users',
                'Messages',
                'Chat rooms',
                'Enable Deezer',
                'Include in Get Music',
                'Clear account',
                'Set up on PC',
                'Preferred quality',
                'Widget: Clock & Date',
                'Widget: Battery Status',
                'Widget: Now Playing Album',
                'Arrange Menu',
                'More',
                'Manage More menu',
                'Background Image Source',
                'Select New Background',
                'Clear Custom Background',
                'Bluetooth Power',
                'Wi-Fi Power',
                'Current Version',
                'Latest Stable',
                'Latest Nightly',
                'Latest Version',
                'Internet Time',
                'Time Zone',
                'Observe Daylight Saving',
                'Sync Time Now',
                'Year',
                'Month',
                'Day',
                'Hour (24H)',
                'Minute',
                'System default',
                'English',
                'Korean',
                'Spanish'
            ]
        }
    ];

    var solarIconFilter = '';

    function solarLabelToken(label) {
        return String(label || '')
            .replace(/[^a-zA-Z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '');
    }

    function solarIconKeyFor(prefix, label) {
        var token = solarLabelToken(label);
        return token ? String(prefix || 'app') + token : '';
    }

    function solarSettingKeyFor(label, prefix) {
        var token = solarLabelToken(String(label || '').split('(')[0]);
        return token ? String(prefix || 'enable') + token : '';
    }

    function ensureSolarPreviewTarget() {
        if (activePreviewIsSolar()) return false;
        var targets = previewTargets();
        var solar = null;
        for (var i = 0; i < targets.length; i += 1) {
            if (targets[i].solar === true || targets[i].id === 'solar') {
                solar = targets[i];
                break;
            }
        }
        if (!solar) return false;
        state.previewTargetId = solar.id;
        state.previewDeviceMode = solar.device;
        if (solar.device === 'y1') state.firmwareVersions.y1 = solar.firmware;
        else if (solar.device === 'y2') state.firmwareVersions.y2 = solar.firmware;
        savePreviewPrefs();
        applyPreviewControlsToSimulator();
        scheduleWorkspaceSave(150);
        toast('Preview As switched to Solar so this launcher-only setting is visible.');
        return true;
    }

    function afterSolarEdit(message) {
        ensureSolarPreviewTarget();
        markDirty();
        renderSolarFlags();
        renderStatusEditor();
        renderFirmwareControl();
        scheduleColorPreview();
        if (message) toast(message);
    }

    function solarBinaryEnabled(config, name, fallback) {
        var solar = config && config.solarConfig;
        if (!solar || typeof solar !== 'object' || Array.isArray(solar)) return !!fallback;
        if (solarConfigKey(solar, 'enable' + name)) return true;
        if (solarConfigKey(solar, 'disable' + name)) return false;
        var setValue = solarConfigKey(solar, 'set' + name);
        if (setValue) return solarValueOn(solar[setValue]);
        return !!fallback;
    }

    function setSolarBinary(name, on) {
        var solar = solarConfigObject(true);
        if (!solar) return;
        ['enable' + name, 'disable' + name, 'set' + name].forEach(function (keyName) {
            var key = solarConfigKey(solar, keyName);
            if (key) delete solar[key];
        });
        solar[(on ? 'enable' : 'disable') + name] = true;
        afterSolarEdit(name.replace(/_/g, ' ') + ': ' + (on ? 'On' : 'Off'));
    }

    function solarSetOption(name, value, fallback) {
        var solar = solarConfigObject(true);
        if (!solar) return fallback;
        var key = solarConfigKey(solar, name);
        var current = key ? solar[key] : undefined;
        if (value === undefined || value === null || value === '') {
            if (key) delete solar[key];
            afterSolarEdit(name.replace(/_/g, ' ') + ': Auto');
            return fallback;
        }
        solar[key || name] = value;
        afterSolarEdit(name.replace(/_/g, ' ') + ': ' + value);
        return current;
    }

    function solarOptionValue(config, name, fallback) {
        var solar = config && config.solarConfig;
        if (!solar || typeof solar !== 'object' || Array.isArray(solar)) return fallback;
        var key = solarConfigKey(solar, name);
        if (!key) return fallback;
        var value = solar[key];
        if (value === true) return 'true';
        if (value === false) return 'false';
        return String(value == null ? '' : value);
    }

    function normalizeSolarHex(value, fallback) {
        var text = String(value || '').trim();
        var hex = /^#([0-9a-f]{3,8})$/i.exec(text);
        if (!hex) return fallback;
        var digits = hex[1];
        if (digits.length === 3 || digits.length === 4) {
            digits = digits
                .split('')
                .map(function (ch) {
                    return ch + ch;
                })
                .join('');
        }
        if (digits.length === 8) digits = digits.slice(0, 6);
        return digits.length === 6 ? '#' + digits.toLowerCase() : fallback;
    }

    function setSolarColor(name, value) {
        var solar = solarConfigObject(true);
        if (!solar) return;
        var key = solarConfigKey(solar, name);
        if (!value) {
            if (key) delete solar[key];
            afterSolarEdit(name + ': Auto');
            return;
        }
        solar[key || name] = value;
        afterSolarEdit(name + ': ' + value);
    }

    function setSolarNumber(name, value, fallback) {
        var solar = solarConfigObject(true);
        if (!solar) return;
        var key = solarConfigKey(solar, name);
        var n = Number(value);
        if (!isFinite(n)) {
            if (key) delete solar[key];
        } else {
            solar[key || name] = Math.max(0, Math.round(n));
        }
        afterSolarEdit(name.replace(/_/g, ' ') + ': ' + (isFinite(n) ? Math.round(n) : fallback));
    }

    function solarKnownIconKeys() {
        var keys = Object.create(null);
        SOLAR_ICON_CATALOG.forEach(function (group) {
            group.labels.forEach(function (label) {
                keys[solarIconKeyFor(group.prefix, label).toLowerCase()] = true;
            });
        });
        return keys;
    }

    function openSolarIconSlot(label, prefix, key) {
        var solar = solarConfigObject(true);
        if (!solar) return;
        var wanted = key || solarIconKeyFor(prefix, label);
        if (!wanted) return;
        var actual = solarConfigKey(solar, wanted) || wanted;
        var path = 'solarConfig.' + actual;
        ensureSolarPreviewTarget();
        var asset = state.assetById && state.assetById[path];
        if (!asset) {
            var current = solar[actual];
            asset = {
                id: path,
                path: path,
                value: typeof current === 'string' ? current.trim() : '',
                label: 'Solar: ' + (label || actual),
                section: 'solarConfig',
                kind: 'image',
                url: '',
                override: null,
                missing: false,
                localMissing: false,
                placeholder: false,
                empty: !current,
                changed: false,
                order: 9999
            };
            state.assetById[path] = asset;
        }
        if (String(asset.value || '').trim()) {
            ensureAssetTrayOpen(path);
            selectAsset(path, { reveal: true });
            focusTrayAsset(path);
            toast('Editing ' + (label || actual) + ' (' + path + ').');
            return;
        }
        openAssetPicker(path);
        toast('Choose artwork for ' + (label || actual) + '. Solar writes ' + path + ' on import.');
    }

    function removeSolarIconKey(key) {
        var solar = solarConfigObject(false);
        if (!solar) return;
        var actual = solarConfigKey(solar, key);
        if (!actual) return;
        delete solar[actual];
        ensureSolarPreviewTarget();
        markDirty();
        rebuildAssets({ deferThumbRefresh: true });
        renderSolarFlags();
        remountPreview('Removing Solar icon ' + key + '…', { preserveScreen: true });
        toast('Removed solarConfig.' + actual + ' from this theme.');
    }

    function solarCustomIconRow(solar, key) {
        var path = 'solarConfig.' + key;
        var value = solar[key];
        var row = document.createElement('div');
        row.className = 'studio-solar-custom-row';
        row.innerHTML =
            '<button type="button" class="studio-solar-icon-btn' +
            (value ? ' is-set' : '') +
            '"><span class="studio-solar-icon-label">' +
            key +
            '</span><span class="studio-solar-icon-value">' +
            (value ? solarFlagFileLabel(value) : 'Auto') +
            '</span></button>' +
            '<button type="button" class="studio-solar-remove" title="Remove this Solar mapping" aria-label="Remove ' +
            key +
            '">\u00d7</button>';
        row.querySelector('.studio-solar-icon-btn').addEventListener('click', function () {
            openSolarIconSlot(key, key.indexOf('settings') === 0 ? 'settings' : 'app', key);
        });
        row.querySelector('.studio-solar-remove').addEventListener('click', function () {
            removeSolarIconKey(key);
        });
        return row;
    }

    function removeSolarSettingKey(key) {
        var solar = solarConfigObject(false);
        if (!solar) return;
        var actual = solarConfigKey(solar, key);
        if (!actual) return;
        delete solar[actual];
        ensureSolarPreviewTarget();
        markDirty();
        renderSolarFlags();
        renderStatusEditor();
        renderFirmwareControl();
        scheduleColorPreview();
        toast('Removed solarConfig.' + actual + ' from this theme.');
    }

    function solarFlagsHost() {
        if (el.solarFlags) return el.solarFlags;
        var pane = document.getElementById('pane-edit');
        if (!pane) return null;
        var host = document.createElement('div');
        host.className = 'studio-solar-flags';
        host.id = 'studio-solar-flags';
        host.innerHTML =
            '<div class="studio-solar-flags-head">' +
            '<div><h3>Solar theme flags</h3>' +
            '<p class="studio-hint">Solar-only keys. Other launchers ignore this block; changing any Solar setting switches <strong>Preview As</strong> to Solar automatically so you can see it.</p></div>' +
            '<span class="studio-solar-flags-badge">Solar</span>' +
            '</div>' +
            '<div class="studio-solar-section">' +
            '<h4>Launcher defaults</h4>' +
            '<div class="studio-solar-toggle-grid">' +
            '<label class="studio-inline-check"><input id="studio-solar-status-match" type="checkbox" /><span>Match status bar to theme text</span></label>' +
            '<label class="studio-inline-check"><input type="checkbox" data-solar-binary="Full_Width_Menus" /><span>Full width menus</span></label>' +
            '<label class="studio-inline-check"><input type="checkbox" data-solar-binary="Menu_Item_Padding" /><span>Menu item padding</span></label>' +
            '<label class="studio-inline-check"><input type="checkbox" data-solar-binary="Infinite_Scroll" /><span>Infinite scroll</span></label>' +
            '<label class="studio-inline-check"><input type="checkbox" data-solar-binary="Menu_Transitions" /><span>Menu transitions</span></label>' +
            '<label class="studio-inline-check"><input type="checkbox" data-solar-binary="Match_Now_Playing_To_Theme" /><span>Match Now Playing to theme</span></label>' +
            '<label class="studio-inline-check"><input type="checkbox" data-solar-binary="Now_Playing_Backdrop" /><span>Now Playing backdrop</span></label>' +
            '<label class="studio-inline-check"><input type="checkbox" data-solar-binary="Show_Now_Playing_Info" /><span>Show Now Playing info</span></label>' +
            '<label class="studio-inline-check"><input type="checkbox" data-solar-binary="Auto_Shut_Down" /><span>Auto shut down</span></label>' +
            '<label class="studio-inline-check"><input type="checkbox" data-solar-binary="Turn_Off_Wi_Fi_When_Idle" /><span>Turn off Wi-Fi when idle</span></label>' +
            '<label class="studio-inline-check"><input type="checkbox" data-solar-binary="USB_Auto_Connect" /><span>USB auto-connect</span></label>' +
            '<label class="studio-inline-check"><input type="checkbox" data-solar-binary="Skip_Plug_In_Prompt" /><span>Skip plug-in prompt</span></label>' +
            '</div>' +
            '<div class="studio-solar-select-grid">' +
            '<label class="studio-solar-art-mode"><span>Album artwork</span><select id="studio-solar-artwork-mode"><option value="theme">Theme default</option><option value="lcd">LCD album art (pixel art)</option><option value="2d">2D (flat)</option><option value="3d">3D perspective</option></select></label>' +
            '<label class="studio-solar-art-mode"><span>Status bar text</span><select id="studio-solar-status-text"><option value="">Theme default</option><option value="Clock">Clock</option><option value="Title">Title</option></select></label>' +
            '<label class="studio-solar-art-mode"><span>Artwork perspective</span><select id="studio-solar-art-perspective"><option value="">Theme default</option><option value="Flat">Flat</option><option value="3D">3D</option></select></label>' +
            '</div>' +
            '<p class="studio-hint">Writes Solar\u2019s <code>enable*</code> / <code>disable*</code> / <code>set*</code> defaults. The same theme still runs on Koensayr, Better-Y, stock Y1 and Y2; those launchers ignore this block.</p>' +
            '</div>' +
            '<details class="studio-solar-section studio-solar-details">' +
            '<summary>Settings defaults in this theme</summary>' +
            '<p class="studio-hint">These are the Solar <code>enable*</code>, <code>disable*</code> and <code>set*</code> keys already carried by this theme. Remove one here or add a replacement below.</p>' +
            '<div class="studio-solar-setting-list" id="studio-solar-setting-list"></div>' +
            '</details>' +
            '<details class="studio-solar-section studio-solar-details">' +
            '<summary>Solar colours, radius & contrast</summary>' +
            '<div class="studio-solar-color-grid">' +
            '<label><span>Home unselected</span><input type="color" data-solar-color="homeUnselectedColor" value="#ffffff" /><button type="button" data-solar-clear-color="homeUnselectedColor">Auto</button></label>' +
            '<label><span>Home selected</span><input type="color" data-solar-color="homeSelectedColor" value="#ffffff" /><button type="button" data-solar-clear-color="homeSelectedColor">Auto</button></label>' +
            '<label><span>Settings unselected</span><input type="color" data-solar-color="settingUnselectedColor" value="#ffffff" /><button type="button" data-solar-clear-color="settingUnselectedColor">Auto</button></label>' +
            '<label><span>Settings selected</span><input type="color" data-solar-color="settingSelectedColor" value="#ffffff" /><button type="button" data-solar-clear-color="settingSelectedColor">Auto</button></label>' +
            '<label><span>Status bar text</span><input type="color" data-solar-color="statusBarTextColor" value="#ffffff" /><button type="button" data-solar-clear-color="statusBarTextColor">Auto</button></label>' +
            '</div>' +
            '<div class="studio-solar-select-grid">' +
            '<label class="studio-solar-art-mode"><span>Panel corner radius</span><input id="studio-solar-radius" type="number" min="0" max="80" step="1" placeholder="10" /></label>' +
            '<label class="studio-inline-check"><input id="studio-solar-high-contrast" type="checkbox" /><span>High-contrast text outline</span></label>' +
            '</div>' +
            '<p class="studio-hint">These feed Solar\u2019s context menu, lists and status bar. The context panel itself stays neutral, like the shipped launcher; your row selection, text and icons are themed.</p>' +
            '</details>' +
            '<details class="studio-solar-section studio-solar-details" open>' +
            '<summary>Home, Settings & submenu icons</summary>' +
            '<div class="studio-solar-icons-head"><span>Pick a label to add or replace its artwork</span><input id="studio-solar-icon-filter" type="search" placeholder="Filter labels\u2026" /></div>' +
            '<div class="studio-solar-icon-grid" id="studio-solar-icon-grid"></div>' +
            '</details>' +
            '<details class="studio-solar-section studio-solar-details">' +
            '<summary>Add a future Solar icon</summary>' +
            '<p class="studio-hint">Solar derives <code>app{Name}</code> or <code>settings{Name}</code> from the English label, replacing non-alphanumeric runs with <code>_</code>. Parenthetical hints are ignored. Add a label now and the theme is ready when a later Solar build draws that row.</p>' +
            '<div class="studio-solar-custom-form">' +
            '<label><span>English label / string match</span><input id="studio-solar-custom-label" type="text" placeholder="e.g. Radio" /></label>' +
            '<label><span>Key family</span><select id="studio-solar-custom-scope"><option value="app">Home shortcut (app*)</option><option value="settings">Settings / submenu (settings*)</option></select></label>' +
            '<label><span>Exact key (optional)</span><input id="studio-solar-custom-key" type="text" placeholder="auto from label" /></label>' +
            '<code id="studio-solar-custom-preview">solarConfig.appRadio</code>' +
            '<button type="button" id="studio-solar-custom-add">Choose artwork\u2026</button>' +
            '</div>' +
            '</details>' +
            '<details class="studio-solar-section studio-solar-details">' +
            '<summary>Add a Solar setting default</summary>' +
            '<p class="studio-hint">Uses the registered English settings label. <strong>Enabled</strong> writes <code>enableName</code>, <strong>Disabled</strong> writes <code>disableName</code>, and <strong>Set value</strong> writes <code>setName</code> with a boolean or English option such as <code>Clock</code>.</p>' +
            '<div class="studio-solar-custom-form">' +
            '<label><span>English settings label</span><input id="studio-solar-setting-label" type="text" placeholder="e.g. Full Width Menus" /></label>' +
            '<label><span>Mode</span><select id="studio-solar-setting-mode"><option value="enable">Enabled</option><option value="disable">Disabled</option><option value="set">Set value</option></select></label>' +
            '<label><span>Set value</span><input id="studio-solar-setting-value" type="text" placeholder="true or Clock" /></label>' +
            '<code id="studio-solar-setting-preview">solarConfig.enableFull_Width_Menus</code>' +
            '<button type="button" id="studio-solar-setting-add">Add default</button>' +
            '</div>' +
            '</details>';
        var anchor = document.getElementById('studio-assets') || document.getElementById('studio-status-editor');
        if (anchor && anchor.parentNode === pane) pane.insertBefore(host, anchor);
        else pane.appendChild(host);
        var toggle = host.querySelector('#studio-solar-status-match');
        if (toggle) toggle.addEventListener('change', function () { setSolarStatusMatch(toggle.checked); });
        var art = host.querySelector('#studio-solar-artwork-mode');
        if (art) art.addEventListener('change', function () { setSolarArtworkMode(art.value); });
        each(host.querySelectorAll('[data-solar-binary]'), function (input) {
            input.addEventListener('change', function () {
                setSolarBinary(input.getAttribute('data-solar-binary'), input.checked);
            });
        });
        var statusText = host.querySelector('#studio-solar-status-text');
        if (statusText) {
            statusText.addEventListener('change', function () {
                solarSetOption('setStatus_Bar_Text', statusText.value, 'Clock');
            });
        }
        var perspective = host.querySelector('#studio-solar-art-perspective');
        if (perspective) {
            perspective.addEventListener('change', function () {
                solarSetOption('setArtwork_Perspective', perspective.value, '3D');
            });
        }
        each(host.querySelectorAll('[data-solar-color]'), function (input) {
            input.addEventListener('change', function () {
                setSolarColor(input.getAttribute('data-solar-color'), input.value);
            });
        });
        each(host.querySelectorAll('[data-solar-clear-color]'), function (button) {
            button.addEventListener('click', function () {
                setSolarColor(button.getAttribute('data-solar-clear-color'), '');
            });
        });
        var radius = host.querySelector('#studio-solar-radius');
        if (radius) {
            radius.addEventListener('change', function () {
                setSolarNumber('button_radius', radius.value, 10);
            });
        }
        var highContrast = host.querySelector('#studio-solar-high-contrast');
        if (highContrast) {
            highContrast.addEventListener('change', function () {
                var solar = solarConfigObject(true);
                if (!solar) return;
                var key = solarConfigKey(solar, 'highContrastText');
                if (highContrast.checked) solar[key || 'highContrastText'] = true;
                else if (key) delete solar[key];
                afterSolarEdit('High-contrast text: ' + (highContrast.checked ? 'On' : 'Off'));
            });
        }
        var filter = host.querySelector('#studio-solar-icon-filter');
        if (filter) {
            filter.value = solarIconFilter;
            filter.addEventListener('input', function () {
                solarIconFilter = filter.value;
                renderSolarFlags();
            });
        }
        function customIconPreview() {
            var label = host.querySelector('#studio-solar-custom-label');
            var scope = host.querySelector('#studio-solar-custom-scope');
            var exact = host.querySelector('#studio-solar-custom-key');
            var preview = host.querySelector('#studio-solar-custom-preview');
            if (!preview) return '';
            var key = String(exact && exact.value ? exact.value : '').trim();
            key = key.replace(/^solarConfig\./, '');
            if (!key) key = solarIconKeyFor(scope ? scope.value : 'app', label ? label.value : '');
            preview.textContent = key ? 'solarConfig.' + key : 'solarConfig.appNewItem';
            return key;
        }
        ['#studio-solar-custom-label', '#studio-solar-custom-scope', '#studio-solar-custom-key'].forEach(
            function (selector) {
                var input = host.querySelector(selector);
                if (input) input.addEventListener('input', customIconPreview);
                if (input) input.addEventListener('change', customIconPreview);
            }
        );
        var customAdd = host.querySelector('#studio-solar-custom-add');
        if (customAdd) {
            customAdd.addEventListener('click', function () {
                var labelInput = host.querySelector('#studio-solar-custom-label');
                var label = String(labelInput && labelInput.value ? labelInput.value : '').trim();
                var scope = host.querySelector('#studio-solar-custom-scope');
                var minKey = scope && scope.value === 'settings' ? 'settings' : 'app';
                var key = customIconPreview();
                if (!label) {
                    toast('Type the English label Solar uses for that row.');
                    return;
                }
                if (!/^(?:app|settings)[A-Za-z0-9_]+$/.test(key)) {
                    toast('Use a Solar key that starts with app or settings, e.g. settingsRadio.');
                    return;
                }
                if (key.indexOf(minKey) !== 0) {
                    toast('The key family and prefix disagree. Use ' + minKey + '*.');
                    return;
                }
                openSolarIconSlot(label, minKey, key);
            });
        }
        function settingPreview() {
            var label = host.querySelector('#studio-solar-setting-label');
            var mode = host.querySelector('#studio-solar-setting-mode');
            var preview = host.querySelector('#studio-solar-setting-preview');
            var key = solarSettingKeyFor(label ? label.value : '', mode ? mode.value : 'enable');
            if (preview) preview.textContent = key ? 'solarConfig.' + key : 'solarConfig.enableExample';
            return key;
        }
        ['#studio-solar-setting-label', '#studio-solar-setting-mode'].forEach(function (selector) {
            var input = host.querySelector(selector);
            if (input) input.addEventListener('input', settingPreview);
            if (input) input.addEventListener('change', settingPreview);
        });
        var settingAdd = host.querySelector('#studio-solar-setting-add');
        if (settingAdd) {
            settingAdd.addEventListener('click', function () {
                var labelInput = host.querySelector('#studio-solar-setting-label');
                var label = String(labelInput && labelInput.value ? labelInput.value : '').trim();
                var mode = host.querySelector('#studio-solar-setting-mode');
                var modeValue = mode ? mode.value : 'enable';
                var key = settingPreview();
                if (!label || !key) {
                    toast('Type the registered English settings label.');
                    return;
                }
                var solar = solarConfigObject(true);
                if (!solar) return;
                var actual = solarConfigKey(solar, key) || key;
                var family = actual.replace(/^(?:enable|disable|set)/, '');
                ['enable', 'disable', 'set'].forEach(function (prefix) {
                    if (prefix === modeValue) return;
                    var stale = solarConfigKey(solar, prefix + family);
                    if (stale) delete solar[stale];
                });
                if (modeValue === 'set') {
                    var valueInput = host.querySelector('#studio-solar-setting-value');
                    var raw = String(valueInput && valueInput.value ? valueInput.value : '').trim();
                    if (!raw) {
                        toast('Set value needs true, false, or an English option label.');
                        return;
                    }
                    solar[actual] = /^(true|false)$/i.test(raw) ? raw.toLowerCase() === 'true' : raw;
                } else {
                    solar[actual] = true;
                }
                afterSolarEdit(label + ' default added as solarConfig.' + actual + '.');
                var valueField = host.querySelector('#studio-solar-setting-value');
                if (valueField) valueField.value = '';
                settingPreview();
            });
        }
        el.solarFlags = host;
        return host;
    }

    function solarFlagFileLabel(value) {
        var text = String(value || '').trim();
        if (!text) return 'Auto';
        var name = text.split(/[\\/]/).pop();
        return name || 'Set';
    }

    function renderSolarFlags() {
        var host = solarFlagsHost();
        if (!host) return;
        var solarTarget = activePreviewIsSolar();
        var toggle = host.querySelector('#studio-solar-status-match');
        var art = host.querySelector('#studio-solar-artwork-mode');
        if (toggle) toggle.checked = solarStatusMatchEnabled(state.config);
        if (art) art.value = solarArtworkMode(state.config);
        var badge = host.querySelector('.studio-solar-flags-badge');
        if (badge) badge.textContent = solarTarget ? 'Live in preview' : 'Solar only';
        var statusText = host.querySelector('#studio-solar-status-text');
        if (statusText) {
            var statusValue = solarOptionValue(state.config, 'setStatus_Bar_Text', '');
            statusText.value = statusValue === 'Title' || statusValue === 'Clock' ? statusValue : '';
        }
        var perspective = host.querySelector('#studio-solar-art-perspective');
        if (perspective) {
            var perspectiveValue = solarOptionValue(state.config, 'setArtwork_Perspective', '');
            perspective.value = perspectiveValue === 'Flat' || perspectiveValue === '3D' ? perspectiveValue : '';
        }
        var binaryDefaults = {
            Full_Width_Menus: false,
            Menu_Item_Padding: true,
            Infinite_Scroll: false,
            Menu_Transitions: true,
            Match_Now_Playing_To_Theme: false,
            Now_Playing_Backdrop: true,
            Show_Now_Playing_Info: false,
            Auto_Shut_Down: false,
            Turn_Off_Wi_Fi_When_Idle: false,
            USB_Auto_Connect: false,
            Skip_Plug_In_Prompt: false
        };
        each(host.querySelectorAll('[data-solar-binary]'), function (input) {
            var name = input.getAttribute('data-solar-binary');
            input.checked = solarBinaryEnabled(state.config, name, binaryDefaults[name]);
        });
        var solar = solarConfigObject(false) || {};
        each(host.querySelectorAll('[data-solar-color]'), function (input) {
            var name = input.getAttribute('data-solar-color');
            var value = solarConfigKey(solar, name) ? solar[solarConfigKey(solar, name)] : '';
            input.value = normalizeSolarHex(value, '#ffffff');
            input.title = value ? String(value) : 'Auto (theme default)';
            var clear = host.querySelector('[data-solar-clear-color="' + name + '"]');
            if (clear) clear.classList.toggle('is-set', !!value);
        });
        var radius = host.querySelector('#studio-solar-radius');
        if (radius) {
            var radiusKey = solarConfigKey(solar, 'button_radius');
            radius.value = radiusKey ? String(solar[radiusKey]) : '';
            radius.placeholder = '10';
        }
        var highContrast = host.querySelector('#studio-solar-high-contrast');
        if (highContrast) highContrast.checked = solarValueOn(solar[solarConfigKey(solar, 'highContrastText')]);
        var settingList = host.querySelector('#studio-solar-setting-list');
        if (settingList) {
            settingList.innerHTML = '';
            var settingKeys = Object.keys(solar).filter(function (key) {
                return /^(?:enable|disable|set)[A-Z]/.test(key);
            });
            if (!settingKeys.length) {
                var empty = document.createElement('p');
                empty.className = 'studio-hint';
                empty.textContent = 'No Solar setting defaults in this theme yet.';
                settingList.appendChild(empty);
            } else {
                settingKeys.sort().forEach(function (key) {
                    var value = solar[key];
                    var row = document.createElement('div');
                    row.className = 'studio-solar-setting-row';
                    var code = document.createElement('code');
                    code.textContent = 'solarConfig.' + key;
                    code.title = code.textContent;
                    var val = document.createElement('span');
                    val.textContent =
                        value === true ? 'true' : value === false ? 'false' : String(value == null ? '' : value);
                    val.title = val.textContent;
                    var remove = document.createElement('button');
                    remove.type = 'button';
                    remove.setAttribute('aria-label', 'Remove ' + key);
                    remove.textContent = '\u00d7';
                    remove.addEventListener('click', function () {
                        removeSolarSettingKey(key);
                    });
                    row.appendChild(code);
                    row.appendChild(val);
                    row.appendChild(remove);
                    settingList.appendChild(row);
                });
            }
        }
        var grid = host.querySelector('#studio-solar-icon-grid');
        if (!grid) return;
        grid.innerHTML = '';
        var filterText = String(solarIconFilter || '').trim().toLowerCase();
        var known = solarKnownIconKeys();
        var renderedKeys = Object.create(null);
        SOLAR_ICON_CATALOG.forEach(function (group) {
            var labels = group.labels.filter(function (label) {
                if (!filterText) return true;
                return (
                    label.toLowerCase().indexOf(filterText) !== -1 ||
                    solarIconKeyFor(group.prefix, label).toLowerCase().indexOf(filterText) !== -1
                );
            });
            if (!labels.length) return;
            var groupLabel = document.createElement('div');
            groupLabel.className = 'studio-solar-icon-group-label';
            groupLabel.textContent = group.group;
            grid.appendChild(groupLabel);
            labels.forEach(function (label) {
                var key = solarIconKeyFor(group.prefix, label);
                if (!key || renderedKeys[key.toLowerCase()]) return;
                renderedKeys[key.toLowerCase()] = true;
                var actual = solarConfigKey(solar, key) || key;
                var path = 'solarConfig.' + actual;
                var value = solar[actual];
                var asset = state.assetById && state.assetById[path];
                var button = document.createElement('button');
                button.type = 'button';
                button.className = 'studio-solar-icon-btn' + (value || (asset && asset.value) ? ' is-set' : '');
                button.title = value
                    ? 'Edit ' + label + ' artwork (' + path + ')'
                    : 'Choose artwork for ' + label + ' (' + path + ')';
                button.innerHTML =
                    '<span class="studio-solar-icon-label">' +
                    label +
                    '</span><code>solarConfig.' +
                    actual +
                    '</code><span class="studio-solar-icon-value">' +
                    (value ? solarFlagFileLabel(value) : 'Auto') +
                    '</span>';
                button.addEventListener('click', function () {
                    openSolarIconSlot(label, group.prefix, actual);
                });
                grid.appendChild(button);
            });
        });
        var custom = Object.keys(solar).filter(function (key) {
            if (!/^(?:app|settings)[A-Za-z0-9_]/.test(key)) return false;
            if (known[key.toLowerCase()]) return false;
            if (!filterText) return true;
            return key.toLowerCase().indexOf(filterText) !== -1;
        });
        if (custom.length) {
            var customLabel = document.createElement('div');
            customLabel.className = 'studio-solar-icon-group-label';
            customLabel.textContent = 'Custom keys in this theme';
            grid.appendChild(customLabel);
            custom.forEach(function (key) {
                grid.appendChild(solarCustomIconRow(solar, key));
            });
        }
    }

    function renderStatusEditor() {
        var host = statusEditorHost();
        if (!host) return;
        var solarTarget = activePreviewIsSolar();
        var editorTitle = host.querySelector('.studio-status-head h3');
        var matchesListText = solarStatusMatchEnabled(state.config);
        if (editorTitle) editorTitle.textContent = 'Status bar';
        renderSolarFlags();
        var fixedRow = host.querySelector('.studio-status-text--fixed');
        if (fixedRow) {
            var strongEl = fixedRow.querySelector('strong');
            var hintEl = fixedRow.querySelector('.studio-hint');
            if (solarTarget) {
                if (strongEl) strongEl.textContent = matchesListText ? 'Matches list-item text' : 'White';
                if (hintEl) {
                    hintEl.textContent = matchesListText
                        ? 'Solar follows the list-item text colour. Change it under Item text in the colour editor.'
                        : 'Solar draws white unless the theme enables “Match the status bar text to list-item text”.';
                }
            } else if (isY2DefaultLoaded()) {
                if (strongEl) strongEl.textContent = 'Dark (Y2 Default)';
                if (hintEl) hintEl.textContent = 'Built-in Y2 Default privilege: only the factory Y2 Default theme uses dark status bar text on light menus.';
            } else {
                if (strongEl) strongEl.textContent = 'White';
                if (hintEl) hintEl.textContent = 'Fixed on stock players. Preview As Solar to opt into list-item text matching.';
            }
        }
        var chips = host.querySelector('.studio-status-chips');
        if (!chips) return;
        chips.innerHTML = '';
        chips.className = 'studio-status-overview';
        chips.setAttribute('role', 'group');
        chips.setAttribute('aria-label', 'Status bar icon groups and preview states');
        STATUS_GROUPS.filter(function (group) {
            return !group.solarOnly || solarTarget;
        }).forEach(function (group) {
            var row = document.createElement('div');
            row.className = 'studio-status-overview-row';
            var name = document.createElement('button');
            name.type = 'button';
            name.className = 'studio-status-overview-name';
            name.title = 'Show the ' + group.label.toLowerCase() + ' artwork in the tray';
            name.innerHTML =
                '<i class="fa-solid ' + group.icon + '" aria-hidden="true"></i>' +
                '<span>' + group.label + '</span>';
            name.addEventListener('click', function () {
                var path = selectedStatusPathForGroup(group.id);
                if (path && state.assetById[path]) {
                    ensureAssetTrayOpen(path);
                    selectAsset(path, { reveal: true });
                    focusTrayAsset(path);
                }
            });
            row.appendChild(name);

            var select = document.createElement('select');
            select.className = 'studio-status-overview-select';
            select.setAttribute('aria-label', group.label + ' state');
            group.options.forEach(function (option) {
                var opt = document.createElement('option');
                opt.value = option[0];
                opt.textContent = option[1];
                select.appendChild(opt);
            });
            select.value = statusGroupValue(group.id);
            select.addEventListener('change', function () {
                applyStatusGroupValue(group.id, select.value);
            });
            row.appendChild(select);

            if (group.visibleKey) {
                var show = document.createElement('label');
                show.className = 'studio-status-overview-shown';
                show.title = 'Preview only: launcher settings decide which icons are drawn.';
                var check = document.createElement('input');
                check.type = 'checkbox';
                check.checked = statusGroupVisible(group.id);
                check.addEventListener('change', function () {
                    setStatusGroupVisible(group.id, check.checked);
                });
                var word = document.createElement('span');
                word.textContent = 'Show';
                show.appendChild(check);
                show.appendChild(word);
                row.appendChild(show);
            } else {
                var charging = document.createElement('label');
                charging.className = 'studio-status-overview-shown';
                charging.title = 'Swap the battery artwork for its charging set.';
                var chargeCheck = document.createElement('input');
                chargeCheck.type = 'checkbox';
                chargeCheck.checked = !!state.statusState.isCharging;
                chargeCheck.addEventListener('change', function () {
                    applyStatusGroupValue('battery', statusGroupValue('battery'), chargeCheck.checked);
                });
                var chargeWord = document.createElement('span');
                chargeWord.textContent = 'Charging';
                charging.appendChild(chargeCheck);
                charging.appendChild(chargeWord);
                row.appendChild(charging);
            }
            chips.appendChild(row);
        });
        host.hidden = false;
    }

    /* —— Masks —— */

    /* Two overlays decide how the menus sit on the wallpaper: one for the home
       list, one for the settings list. They are ordinary image slots, but they
       are easy to lose among eighty other assets, so they get their own panel
       with the same replace / blank / swap-from-theme actions. */
    var MASK_SLOTS = [
        { id: 'desktopMask', label: 'Home menu mask', screen: 'Home screen' },
        { id: 'settingConfig.settingMask', label: 'Settings mask', screen: 'Settings list' }
    ];

    var assetSwitchMenu = null;
    var assetSwitchAnchor = null;

    /* The little chevron next to a preview heading. It opens the set the asset
       belongs to (the two masks, or the rest of its section) so the large
       preview can be switched without finding a row or pressing Show. */
    function assetSwitchButton(assetId, label) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'studio-asset-switch-toggle';
        btn.setAttribute('aria-haspopup', 'menu');
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('data-asset-switch', assetId);
        btn.title = 'Preview another asset from ' + (label || 'this set');
        var icon = document.createElement('i');
        icon.className = 'fa-solid fa-chevron-down';
        icon.setAttribute('aria-hidden', 'true');
        btn.appendChild(icon);
        btn.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            /* The detail heading reuses one button as the selection changes,
               so read the current id rather than the one it was born with. */
            openAssetSwitchMenu(btn, btn.getAttribute('data-asset-switch') || assetId);
        });
        return btn;
    }

    function assetSwitchSet(asset) {
        if (!asset) return [];
        if (maskScreenFor(asset)) {
            return MASK_SLOTS.map(function (slot) {
                return state.assetById[slot.id];
            }).filter(Boolean);
        }
        return state.assets.filter(function (item) {
            return item.section === asset.section;
        });
    }

    function closeAssetSwitchMenu() {
        if (assetSwitchMenu && assetSwitchMenu.parentNode) assetSwitchMenu.parentNode.removeChild(assetSwitchMenu);
        if (assetSwitchAnchor) assetSwitchAnchor.setAttribute('aria-expanded', 'false');
        assetSwitchMenu = null;
        assetSwitchAnchor = null;
        document.removeEventListener('pointerdown', onAssetSwitchOutside, true);
        document.removeEventListener('keydown', onAssetSwitchKey, true);
    }

    function onAssetSwitchOutside(event) {
        if (assetSwitchMenu && assetSwitchMenu.contains(event.target)) return;
        if (assetSwitchAnchor && assetSwitchAnchor.contains(event.target)) return;
        closeAssetSwitchMenu();
    }

    function onAssetSwitchKey(event) {
        if (event.key === 'Escape') closeAssetSwitchMenu();
    }

    function openAssetSwitchMenu(anchor, currentId) {
        closeAssetSwitchMenu();
        var asset = state.assetById[currentId];
        if (!asset) return;
        var items = assetSwitchSet(asset);
        if (!items.length) return;

        var menu = document.createElement('div');
        menu.className = 'studio-asset-switch-menu';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', 'Preview another asset from this set');

        items.forEach(function (item) {
            var row = document.createElement('button');
            row.type = 'button';
            row.className = 'studio-asset-switch-item' + (item.id === currentId ? ' is-current' : '');
            row.setAttribute('role', 'menuitem');
            var thumb = document.createElement('span');
            thumb.className = 'studio-asset-switch-thumb';
            if (item.url && item.kind === 'image' && !item.missingFile) {
                var img = document.createElement('img');
                img.src = item.url;
                img.alt = '';
                thumb.appendChild(img);
            } else {
                var glyph = document.createElement('i');
                glyph.className = item.kind === 'font' ? 'fa-solid fa-font' : 'fa-regular fa-image';
                glyph.setAttribute('aria-hidden', 'true');
                thumb.appendChild(glyph);
            }
            var text = document.createElement('span');
            text.className = 'studio-asset-switch-copy';
            var name = document.createElement('strong');
            name.textContent = item.label;
            var file = document.createElement('span');
            file.textContent = assetFileLabel(item);
            text.appendChild(name);
            text.appendChild(file);
            row.appendChild(thumb);
            row.appendChild(text);
            if (item.id === currentId) {
                var check = document.createElement('i');
                check.className = 'fa-solid fa-check studio-asset-switch-check';
                check.setAttribute('aria-hidden', 'true');
                row.appendChild(check);
            }
            row.addEventListener('click', function () {
                closeAssetSwitchMenu();
                selectAsset(item.id, { reveal: true });
                focusTrayAsset(item.id);
            });
            menu.appendChild(row);
        });

        document.body.appendChild(menu);
        assetSwitchMenu = menu;
        assetSwitchAnchor = anchor;
        anchor.setAttribute('aria-expanded', 'true');
        var box = anchor.getBoundingClientRect();
        var left = Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, box.right - menu.offsetWidth));
        var top = box.bottom + 6;
        if (top + menu.offsetHeight > window.innerHeight - 8) {
            top = Math.max(8, box.top - menu.offsetHeight - 6);
        }
        menu.style.left = left + 'px';
        menu.style.top = top + 'px';
        document.addEventListener('pointerdown', onAssetSwitchOutside, true);
        document.addEventListener('keydown', onAssetSwitchKey, true);
        var first = menu.querySelector('.is-current') || menu.querySelector('.studio-asset-switch-item');
        if (first) first.focus();
    }

    function maskActionButton(id, action, icon, label, primary) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-mask-action', action);
        btn.setAttribute('data-mask-id', id);
        if (primary) btn.className = 'is-primary';
        btn.title = label;
        var glyph = document.createElement('i');
        glyph.className = 'fa-solid ' + icon;
        glyph.setAttribute('aria-hidden', 'true');
        var text = document.createElement('span');
        text.textContent = label;
        btn.appendChild(glyph);
        btn.appendChild(text);
        return btn;
    }

    function renderMaskEditor() {
        if (!el.maskEditor) return;
        var slots = MASK_SLOTS.filter(function (slot) {
            return !!state.assetById[slot.id];
        });
        el.maskEditor.innerHTML = '';
        el.maskEditor.hidden = slots.length === 0;
        if (!slots.length) return;

        var head = document.createElement('div');
        head.className = 'studio-mask-head';
        var title = document.createElement('p');
        title.className = 'studio-eyebrow';
        title.textContent = 'Masks';
        var hint = document.createElement('span');
        hint.textContent = slots.length + (slots.length === 1 ? ' overlay' : ' overlays');
        head.appendChild(title);
        head.appendChild(hint);
        el.maskEditor.appendChild(head);

        var grid = document.createElement('div');
        grid.className = 'studio-mask-grid';
        slots.forEach(function (slot) {
            var asset = state.assetById[slot.id];
            var status = assetStatus(asset);
            var card = document.createElement('article');
            card.className = 'studio-mask-card';
            card.setAttribute('data-mask-slot', slot.id);

            var top = document.createElement('div');
            top.className = 'studio-mask-top';
            var art = document.createElement('span');
            art.className = 'studio-mask-art';
            /* Prefer the live screen crop; the file itself is only the fallback
               until the preview has mounted (refreshMaskThumbs retries). */
            var cropPainted = paintMaskCardCrop(art, asset);
            if (cropPainted) {
                art.classList.add('has-live-crop');
                var fallbackImg = document.createElement('img');
                fallbackImg.alt = '';
                fallbackImg.src = asset.url || '';
                art.appendChild(fallbackImg);
            } else if (asset.url && asset.kind === 'image' && !asset.missingFile) {
                var img = document.createElement('img');
                img.alt = '';
                img.src = asset.url;
                art.appendChild(img);
            } else {
                art.innerHTML = '<i class="fa-regular fa-image" aria-hidden="true"></i>';
            }
            var copy = document.createElement('span');
            copy.className = 'studio-mask-copy';
            var nameRow = document.createElement('span');
            nameRow.className = 'studio-mask-title';
            var name = document.createElement('strong');
            name.textContent = slot.label;
            nameRow.appendChild(name);
            nameRow.appendChild(assetSwitchButton(slot.id, slot.label));
            var file = document.createElement('span');
            file.textContent = assetFileLabel(asset) + ' · ' + slot.screen;
            file.title = asset.placeholder
                ? 'Blank: the transparent.png placeholder keeps the device from drawing its own art'
                : asset.value || 'Blank';
            var badge = document.createElement('span');
            badge.className = 'studio-mask-badge is-' + status.key;
            badge.textContent = status.label;
            copy.appendChild(nameRow);
            copy.appendChild(file);
            copy.appendChild(badge);
            top.appendChild(art);
            top.appendChild(copy);

            var actions = document.createElement('div');
            actions.className = 'studio-mask-actions';
            actions.appendChild(maskActionButton(slot.id, 'preview', 'fa-eye', 'Show', false));
            actions.appendChild(maskActionButton(slot.id, 'replace', 'fa-images', 'Replace', true));
            actions.appendChild(maskActionButton(slot.id, 'save', 'fa-download', 'Save', false));
            actions.appendChild(maskActionButton(slot.id, 'blank', 'fa-trash-can', 'Blank', false));
            actions.appendChild(maskActionButton(slot.id, 'theme', 'fa-palette', 'Theme', false));

            card.appendChild(top);
            card.appendChild(actions);
            grid.appendChild(card);
        });
        el.maskEditor.appendChild(grid);

        var foot = document.createElement('p');
        foot.className = 'studio-mask-hint';
        foot.textContent = 'Blank swaps in a fully transparent PNG, so the device keeps the gap instead of drawing its own overlay.';
        el.maskEditor.appendChild(foot);
    }

    function assetStatus(asset) {
        if (asset.override && !asset.override.placeholder) return { label: 'Replaced', key: 'changed' };
        if (asset.localMissing) return { label: 'Missing', key: 'missing' };
        if (asset.missingFile) return { label: 'Missing', key: 'missing' };
        if (asset.placeholder || asset.empty) {
            return isSystemFallbackSlot(asset.path)
                ? { label: 'System default', key: 'empty' }
                : { label: 'Blank', key: 'empty' };
        }
        if (asset.changed) return { label: 'Changed', key: 'changed' };
        return { label: 'Ready', key: 'ready' };
    }

    /* A blank slot never shows a filename: it shows what it is. */
    function assetFileLabel(asset) {
        if (!asset) return 'Blank';
        if (asset.missingFile) return (fileName(asset.missingValue) || 'file') + ' (missing)';
        if (asset.placeholder || !String(asset.value || '').trim()) {
            return isSystemFallbackSlot(asset.path) ? 'System default' : 'Blank';
        }
        return fileName(asset.value) || 'Blank';
    }

    /* One list of actions for the tray row, the detail plate and the floating
       strip beside a selection in the live preview: the three surfaces must
       never drift apart. */
    function assetActionSpecs(asset) {
        var label = asset.label;
        var specs = [
            ['import', 'fa-images', 'Replace the file for ' + label],
            ['theme', 'fa-palette', 'Use ' + label + ' from another gallery theme'],
            ['save', 'fa-download', (saveTarget.saveAssetLabel || 'Save asset') + ' (' + label + ')'],
            ['paste', 'fa-paste', 'Paste into ' + label]
        ];
        if (asset.kind !== 'font' && (!isSystemFallbackSlot(asset.path) || !asset.empty)) {
            specs.push([
                'blank',
                'fa-trash-can',
                isSystemFallbackSlot(asset.path)
                    ? 'Clear ' + label + ' and use the player default'
                    : 'Bin ' + label + ' and use a transparent placeholder'
            ]);
        }
        if (asset.changed) {
            specs.push(['reset', 'fa-rotate-left', 'Reset ' + label + ' to the theme original']);
        }
        return specs;
    }

    function runAssetAction(kind, id) {
        if (!id || !state.assetById[id]) return;
        if (kind === 'import') openAssetPicker(id);
        else if (kind === 'theme') openThemePicker(id);
        else if (kind === 'save') downloadAsset(id);
        else if (kind === 'blank') blankAsset(id);
        else if (kind === 'reset') resetAsset(id);
        else pasteIntoAsset(id);
    }

    function createAssetRow(asset) {
        var status = assetStatus(asset);
        var row = document.createElement('div');
        row.className = 'studio-asset-row is-' + status.key;
        row.setAttribute('role', 'listitem');
        row.setAttribute('tabindex', '0');
        row.setAttribute('data-asset-id', asset.id);
        row.setAttribute('aria-label', asset.label + ', ' + (asset.value || 'no file') + ', ' + status.label);

        var thumb = document.createElement('span');
        thumb.className = 'studio-asset-thumb';
        decorateAssetThumb(thumb, asset);
        if (asset.url && asset.kind === 'image' && !asset.missingFile) {
            var img = document.createElement('img');
            img.loading = 'lazy';
            img.alt = '';
            img.src = asset.url;
            thumb.appendChild(img);
        } else {
            var icon = document.createElement('i');
            icon.className = asset.kind === 'font' ? 'fa-solid fa-font' : 'fa-regular fa-image';
            icon.setAttribute('aria-hidden', 'true');
            thumb.appendChild(icon);
        }

        var copy = document.createElement('span');
        copy.className = 'studio-asset-row-copy';
        var name = document.createElement('strong');
        name.textContent = asset.label;
        name.title = asset.label;
        var file = document.createElement('span');
        file.textContent = assetFileLabel(asset) + ' · ' + assetSizeLabel(asset);
        file.title = asset.placeholder
            ? 'Blank: the transparent.png placeholder keeps the device from drawing its own art'
            : asset.value || 'Blank';
        copy.appendChild(name);
        copy.appendChild(file);

        var meta = document.createElement('span');
        meta.className = 'studio-asset-row-meta';
        var fwHint = assetFirmwareHint(asset);
        if (fwHint) {
            var fwBadge = document.createElement('span');
            fwBadge.className = 'studio-fw-badge is-' + fwHint.tone;
            fwBadge.textContent = fwHint.badge;
            fwBadge.title = fwHint.note;
            meta.appendChild(fwBadge);
        }
        var badge = document.createElement('span');
        badge.className = 'studio-asset-badge';
        badge.textContent = status.label;
        meta.appendChild(badge);

        var actions = document.createElement('span');
        actions.className = 'studio-asset-row-actions';
        assetActionSpecs(asset).forEach(function (action) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'studio-asset-row-action';
            btn.setAttribute('data-asset-action', action[0]);
            btn.setAttribute('aria-label', action[2]);
            btn.title = action[2];
            var actionIcon = document.createElement('i');
            actionIcon.className = 'fa-solid ' + action[1];
            actionIcon.setAttribute('aria-hidden', 'true');
            btn.appendChild(actionIcon);
            actions.appendChild(btn);
        });

        row.appendChild(thumb);
        row.appendChild(copy);
        row.appendChild(meta);
        row.appendChild(actions);
        return row;
    }

    /* An asset rarely stands alone: a menu row is its icon plus the item
       background, the selected background and the right arrow. Editing an icon
       from the preview should surface that group next to the row it belongs to,
       which is the difference between a usable tray and a search exercise on a
       phone. */
    function toggleStem(id) {
        var match = String(id || '').match(/^(.*?)(on|off)$/i);
        return match ? match[1].toLowerCase() : '';
    }

    function bluetoothCounterpartId(id) {
        if (id === 'homePageConfig.bluetooth') return 'settingConfig.bluetooth';
        if (id === 'settingConfig.bluetooth') return 'homePageConfig.bluetooth';
        return '';
    }

    function relatedIdsFor(id) {
        var out = [];
        function add(candidate) {
            if (!candidate || candidate === id) return;
            if (!state.assetById[candidate] || out.indexOf(candidate) !== -1) return;
            out.push(candidate);
        }
        var itemChrome = [
            'itemConfig.itemSelectedBackground',
            'itemConfig.itemBackground',
            'itemConfig.itemRightArrow'
        ];
        var bluetoothPartner = bluetoothCounterpartId(id);
        if (bluetoothPartner) {
            add(bluetoothPartner);
            itemChrome.forEach(add);
            add('fontFamily');
            return out;
        }
        var stem = toggleStem(id);
        if (/^homePageConfig\./.test(id)) {
            itemChrome.forEach(add);
            if (stem) {
                state.assets.forEach(function (asset) {
                    if (asset.id !== id && toggleStem(asset.id) === stem) add(asset.id);
                });
            }
            add('fontFamily');
            ['menuConfig.menuItemSelectedBackground', 'menuConfig.menuItemBackground'].forEach(add);
        } else if (/^(setting|item|file)Config\./.test(id)) {
            itemChrome.forEach(add);
            if (stem) {
                state.assets.forEach(function (asset) {
                    if (asset.id !== id && toggleStem(asset.id) === stem) add(asset.id);
                });
            }
            add('fontFamily');
        } else if (/^menuConfig\./.test(id)) {
            ['menuConfig.menuItemSelectedBackground', 'menuConfig.menuItemBackground'].forEach(add);
            add('fontFamily');
        } else if (/^dialogConfig\./.test(id)) {
            ['dialogConfig.dialogOptionSelectedBackground', 'dialogConfig.dialogOptionBackground'].forEach(add);
            add('fontFamily');
        } else if (stem) {
            state.assets.forEach(function (asset) {
                if (asset.id !== id && toggleStem(asset.id) === stem) add(asset.id);
            });
        }
        return out;
    }

    function setRelatedAssets(id, explicitIds, title, colorAnchorId) {
        state.relatedAnchor = id || '';
        state.relatedTitle = id && title ? String(title) : '';
        state.relatedIds = !id
            ? []
            : explicitIds && explicitIds.length
              ? explicitIds.filter(function (candidate, idx, arr) {
                    return (
                        candidate &&
                        candidate !== id &&
                        !!state.assetById[candidate] &&
                        arr.indexOf(candidate) === idx
                    );
                })
              : relatedIdsFor(id);
        state.relatedColors = !id ? [] : relatedColorPaths(colorAnchorId || id);
        renderAssets();
    }

    function clearRelatedAssets() {
        if (!state.relatedAnchor && !state.relatedIds.length) return false;
        state.relatedAnchor = '';
        state.relatedIds = [];
        state.relatedTitle = '';
        state.relatedColors = [];
        renderAssets();
        return true;
    }

    function statusStripIds(exceptId) {
        return state.assets
            .filter(function (item) {
                return /^statusConfig\./.test(item.id) || item.id === 'fontFamily';
            })
            .map(function (item) {
                return item.id;
            })
            .filter(function (itemId) {
                return itemId !== exceptId;
            });
    }

    function createRelatedBlock(anchorId) {
        var colourDefs = colorDefsForPaths(state.relatedColors);
        if ((!state.relatedIds.length && !colourDefs.length) || anchorId !== state.relatedAnchor) {
            return null;
        }
        var wrap = document.createElement('div');
        wrap.className = 'studio-related';
        var head = document.createElement('div');
        head.className = 'studio-related-head';
        var title = document.createElement('span');
        title.textContent = state.relatedTitle || 'Also used by this item';
        var count = document.createElement('span');
        count.className = 'studio-related-count';
        count.textContent = state.relatedIds.length
            ? state.relatedIds.length + ' related'
            : colourDefs.length + ' colours';
        var close = document.createElement('button');
        close.type = 'button';
        close.className = 'studio-related-close';
        close.setAttribute('data-related-close', '');
        close.setAttribute('aria-label', 'Hide the related assets');
        close.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
        head.appendChild(title);
        head.appendChild(count);
        head.appendChild(close);
        wrap.appendChild(head);
        state.relatedIds.forEach(function (id) {
            var asset = state.assetById[id];
            if (asset) wrap.appendChild(createAssetRow(asset));
        });
        if (colourDefs.length) {
            var sub = document.createElement('div');
            sub.className = 'studio-related-sub';
            sub.textContent = 'Colours';
            wrap.appendChild(sub);
            colourDefs.forEach(function (def) {
                wrap.appendChild(createColorRow(def));
            });
        }
        return wrap;
    }

    /* Gallery themes get their gaps from the build-time manifest; dropped-in
       packages get them from the exported file list. Both should count here so
       the Missing filter matches the badges a row shows. */
    function isMissingAsset(asset) {
        return !!(asset.localMissing || asset.missingFile);
    }

    /* Battery art is one ladder of eight levels, not eight unrelated icons:
       four discharging steps and the matching charging steps. Grouping them
       keeps every level in one place instead of scattering them through the
       status bar glyphs. */
    var BATTERY_ASSET_RE = /^statusConfig\.battery(?:Charging)?\.\d+$/;
    var BATTERY_GROUP = 'Battery levels';

    function assetGroupName(asset) {
        return BATTERY_ASSET_RE.test(asset.path) ? BATTERY_GROUP : asset.section;
    }

    function assetMatchesFilter(asset, filter) {
        if (filter === 'missing') return isMissingAsset(asset);
        if (filter === 'changed') return !!asset.changed;
        return true;
    }

    function renderAssets(opts) {
        opts = opts || {};
        if (!el.assetList) return;
        var all = state.assets;
        var missing = all.filter(isMissingAsset).length;
        var changed = all.filter(function (asset) {
            return asset.changed;
        }).length;
        if (el.assetCountAll) el.assetCountAll.textContent = String(all.length);
        if (el.assetCountMissing) el.assetCountMissing.textContent = String(missing);
        if (el.assetCountChanged) el.assetCountChanged.textContent = String(changed);

        var filter = state.assetFilter;
        each(document.querySelectorAll('[data-asset-filter]'), function (btn) {
            var active = btn.getAttribute('data-asset-filter') === filter;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });

        var visible = all.filter(function (asset) {
            return assetMatchesFilter(asset, filter);
        });
        var fontColors = filter === 'all' ? typographyColorDefs() : [];
        /* Re-rendering after an asset change must not move the reader: the row
           they just edited stays where it was instead of jumping to the top. */
        var keepScroll = el.assetList.scrollTop;
        /* Keep the edited row under the pointer, not just the scroll offset: a
           rebuild can change how tall everything above it is, so restoring
           scrollTop alone still moves the row away. */
        var anchorId = state.selectedAssetId;
        var anchorOffset = null;
        if (anchorId) {
            var anchorRow = el.assetList.querySelector('[data-asset-id="' + anchorId + '"]');
            if (anchorRow) {
                anchorOffset = anchorRow.getBoundingClientRect().top - el.assetList.getBoundingClientRect().top;
            }
        }
        el.assetList.innerHTML = '';
        if (el.assetEmpty) {
            el.assetEmpty.hidden = visible.length > 0 || fontColors.length > 0;
            el.assetEmpty.textContent = all.length
                ? 'No assets match this filter.'
                : 'This theme does not declare any image or font assets in config.json.';
        }

        var groups = Object.create(null);
        visible.forEach(function (asset) {
            var groupName = assetGroupName(asset);
            if (!groups[groupName]) groups[groupName] = [];
            groups[groupName].push(asset);
        });
        /* The battery ladder sits straight after the rest of the status bar so
           its levels read as one set rather than being split by the Bluetooth
           and headset glyphs that sort between them. */
        var groupNames = Object.keys(groups);
        if (groupNames.indexOf(BATTERY_GROUP) !== -1) {
            groupNames.splice(groupNames.indexOf(BATTERY_GROUP), 1);
            var statusAt = groupNames.indexOf('Status bar');
            groupNames.splice(statusAt === -1 ? 0 : statusAt + 1, 0, BATTERY_GROUP);
        }
        /* Even a package with no font still has text colour choices. Keep one
           Font family tray for them rather than burying them in Colours. */
        if (filter === 'all' && fontColors.length && !groups['Font family']) {
            groups['Font family'] = [];
        }
        groupNames.forEach(function (sectionName) {
            var group = document.createElement('details');
            group.className = 'studio-asset-group';
            var trayKey = 'asset:' + sectionName;
            /* The battery ladder opens up front: its eight levels are the one
               set a reader most often steps through. */
            group.open =
                state.openTrays[trayKey] === undefined
                    ? sectionName === BATTERY_GROUP
                    : !!state.openTrays[trayKey];
            group.addEventListener('toggle', function () {
                state.openTrays[trayKey] = group.open;
                if (group.open) {
                    window.requestAnimationFrame(function () {
                        refreshGroupThumbs(group);
                    });
                }
            });
            var summary = document.createElement('summary');
            summary.className = 'studio-asset-group-head';
            var title = document.createElement('span');
            title.textContent = sectionName;
            var sectionColors = sectionName === 'Font family' && filter === 'all' ? fontColors : [];
            var count = document.createElement('span');
            count.className = 'studio-asset-group-count';
            count.textContent = groups[sectionName].length + sectionColors.length;
            summary.appendChild(title);
            summary.appendChild(count);
            group.appendChild(summary);
            var body = document.createElement('div');
            body.className = 'studio-asset-group-body';
            groups[sectionName].forEach(function (asset) {
                body.appendChild(createAssetRow(asset));
                if (asset.id === state.relatedAnchor) {
                    var related = createRelatedBlock(asset.id);
                    if (related) body.appendChild(related);
                }
            });
            if (sectionColors.length) {
                var sub = document.createElement('div');
                sub.className = 'studio-related-sub';
                sub.textContent = 'Text colours';
                body.appendChild(sub);
                sectionColors.forEach(function (def) {
                    body.appendChild(createColorRow(def));
                });
            }
            group.appendChild(body);
            el.assetList.appendChild(group);
        });
        paintAssetSelection();
        if (anchorId && anchorOffset != null) {
            var anchorRowAfter = el.assetList.querySelector('[data-asset-id="' + anchorId + '"]');
            if (anchorRowAfter) {
                var drift =
                    anchorRowAfter.getBoundingClientRect().top -
                    el.assetList.getBoundingClientRect().top -
                    anchorOffset;
                if (drift) el.assetList.scrollTop += drift;
            } else if (keepScroll) {
                el.assetList.scrollTop = keepScroll;
            }
        } else if (keepScroll) {
            el.assetList.scrollTop = keepScroll;
        }
        if (state.selectedAssetId) highlightPreviewAsset(state.selectedAssetId);
        if (!opts.deferThumbRefresh) scheduleThumbRefresh(30);
    }

    /* A pick made in the preview (a battery level, a status glyph) has to land
       on its row in the tray: open the group that holds it and scroll the list
       only when the row is actually out of view, so a click on an already
       visible row never moves the tray. */
    function revealAssetRow(id) {
        if (!el.assetList || !id) return;
        var row = el.assetList.querySelector('[data-asset-id="' + id + '"]');
        if (!row) return;
        var group = row.closest('details');
        while (group) {
            if (!group.open) group.open = true;
            group = group.parentElement ? group.parentElement.closest('details') : null;
        }
        var list = el.assetList;
        var listRect = list.getBoundingClientRect();
        var rowRect = row.getBoundingClientRect();
        var pad = 14;
        if (rowRect.top >= listRect.top + pad && rowRect.bottom <= listRect.bottom - pad) return;
        list.scrollTop += rowRect.top - listRect.top - (list.clientHeight - rowRect.height) / 2;
    }

    /* Page-level scroll is a touch affordance. A narrow desktop pane also
       matches the width query, but a mouse click should leave the viewport
       exactly where the reader was working; only a coarse pointer moves it. */
    function shouldScrollAssetPanel() {
        try {
            return (
                window.matchMedia('(max-width: 940px)').matches &&
                window.matchMedia('(pointer: coarse)').matches
            );
        } catch (e) {
            return false;
        }
    }

    function paintAssetSelection() {
        each(el.assetList ? el.assetList.querySelectorAll('[data-asset-id]') : [], function (row) {
            var active = row.getAttribute('data-asset-id') === state.selectedAssetId;
            row.classList.toggle('is-selected', active);
            row.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        updateAssetDetail();
    }

    /* Ask the simulator to show the screen that draws this asset, so picking a
       row in the tray lands on the right menu screen instead of requiring the
       reader to find it themselves. */
    function revealAssetContext(id) {
        var api = el.preview ? el.preview._y1TpApi : null;
        if (!api || typeof api.revealAsset !== 'function') return false;
        var moved = false;
        try {
            moved = api.revealAsset(id);
        } catch (e) {
            moved = false;
        }
        if (!moved) return false;
        window.setTimeout(function () {
            highlightPreviewAsset(id);
            /* revealAsset may have switched screens, so the detail plate can
               now crop the screen that actually contains this asset. */
            if (state.selectedAssetId === id) updateAssetDetail();
            var nodes = previewAssetNodes(id);
            if (!nodes.length) return;
            if (shouldScrollAssetPanel()) {
                try {
                    nodes[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
                } catch (e) {}
            }
        }, 90);
        return true;
    }

    /* Each status icon stands for a state. Choosing its art is also choosing
       that state, so picking the low battery draws a low battery in the
       preview instead of leaving the old level on screen. */
    var STATUS_STATE_ASSETS = {
        'statusConfig.blConnected': { bluetoothState: 'connected' },
        'statusConfig.blConnecting': { bluetoothState: 'connecting' },
        'statusConfig.blDisconnected': { bluetoothState: 'disconnected' },
        'solarConfig.wifi.0': { wifiState: '0' },
        'solarConfig.wifi.1': { wifiState: '1' },
        'solarConfig.wifi.2': { wifiState: '2' },
        'statusConfig.wifi.0': { wifiState: '0' },
        'statusConfig.wifi.1': { wifiState: '1' },
        'statusConfig.wifi.2': { wifiState: '2' },
        'statusConfig.headsetWithMic': { headsetState: 'withMic' },
        'statusConfig.headsetWithoutMic': { headsetState: 'withoutMic' },
        'statusConfig.playing': { playState: 'playing' },
        'statusConfig.pause': { playState: 'pause' },
        'statusConfig.stop': { playState: 'stop' },
        'statusConfig.fmPlaying': { playState: 'fmPlaying' },
        'statusConfig.audiobookPlaying': { playState: 'audiobookPlaying' }
    };

    function statusStatePatchFor(path) {
        var key = String(path || '');
        if (STATUS_STATE_ASSETS[key]) return STATUS_STATE_ASSETS[key];
        var battery = /^statusConfig\.battery\.(\d)$/.exec(key);
        if (battery) return { batteryLevel: Number(battery[1]), isCharging: false };
        var charging = /^statusConfig\.batteryCharging\.(\d)$/.exec(key);
        if (charging) return { batteryLevel: Number(charging[1]), isCharging: true };
        return null;
    }

    function batteryLevelFromPath(path) {
        var match = /^statusConfig\.battery(?:Charging)?\.(\d)$/.exec(String(path || ''));
        return match ? Number(match[1]) : null;
    }

    /* Step to the next battery level in the same set (discharging stays
       discharging, charging stays charging). The toolbar's charging switch
       changes sets; these arrows walk the four levels without leaving the
       preview. */
    function stepBatteryAssetId(path, delta) {
        var match = /^(statusConfig\.battery(?:Charging)?)\.(\d)$/.exec(String(path || ''));
        if (!match) return '';
        var start = Number(match[2]);
        for (var step = 1; step <= 4; step += 1) {
            var level = (start + delta * step + 40) % 4;
            var nextId = match[1] + '.' + level;
            if (state.assetById[nextId]) return nextId;
        }
        return '';
    }

    /* The four status groups the player can draw. Keeping this list beside the
       simulator's own state names means the toolbar, the tray detail and the
       empty-bar click all speak one vocabulary. */
    var STATUS_GROUPS = [
        {
            id: 'playback',
            label: 'Playback',
            short: 'Play',
            icon: 'fa-play',
            visibleKey: 'playState',
            defaultValue: 'playing',
            options: [
                ['playing', 'Playing'],
                ['pause', 'Paused'],
                ['fmPlaying', 'FM playing'],
                ['audiobookPlaying', 'Audiobook'],
                ['stop', 'Stopped']
            ]
        },
        {
            id: 'bluetooth',
            label: 'Bluetooth',
            short: 'BT',
            icon: 'fa-bluetooth-b',
            visibleKey: 'bluetoothState',
            defaultValue: 'connected',
            options: [
                ['connected', 'Connected'],
                ['connecting', 'Connecting'],
                ['disconnected', 'Disconnected']
            ]
        },
        {
            id: 'headset',
            label: 'Headset',
            short: 'Headset',
            icon: 'fa-headphones',
            visibleKey: 'headsetState',
            defaultValue: 'withMic',
            options: [
                ['withMic', 'With microphone'],
                ['withoutMic', 'Without microphone']
            ]
        },
        {
            id: 'wifi',
            label: 'Wi-Fi',
            short: 'Wi-Fi',
            icon: 'fa-wifi',
            visibleKey: 'wifiState',
            defaultValue: '2',
            solarOnly: true,
            options: [
                ['0', 'Weak signal'],
                ['1', 'Medium signal'],
                ['2', 'Strong signal']
            ]
        },
        {
            id: 'battery',
            label: 'Battery',
            short: 'Battery',
            icon: 'fa-battery-three-quarters',
            visibleKey: '',
            defaultValue: '3',
            options: [
                ['3', '100%'],
                ['2', '75%'],
                ['1', '50%'],
                ['0', '25%']
            ]
        }
    ];

    function statusGroupDef(id) {
        for (var i = 0; i < STATUS_GROUPS.length; i += 1) {
            if (STATUS_GROUPS[i].id === id) return STATUS_GROUPS[i];
        }
        return null;
    }

    function statusGroupForPath(path) {
        var id = String(path || '');
        if (/^statusConfig\.(?:playing|pause|stop|fmPlaying|audiobookPlaying)$/.test(id)) return 'playback';
        if (/^statusConfig\.bl/.test(id)) return 'bluetooth';
        if (/^statusConfig\.headset/.test(id)) return 'headset';
        if (/^statusConfig\.battery/.test(id)) return 'battery';
        if (/^(?:solarConfig|statusConfig)\.wifi\./.test(id)) return 'wifi';
        return '';
    }

    function statusGroupValue(groupId) {
        var def = statusGroupDef(groupId);
        if (!def) return '';
        var status = state.statusState || {};
        if (groupId === 'battery') return String(status.batteryLevel == null ? 3 : status.batteryLevel);
        if (groupId === 'playback') return status.playState || def.defaultValue;
        if (groupId === 'bluetooth') return status.bluetoothState || def.defaultValue;
        if (groupId === 'headset') return status.headsetState || def.defaultValue;
        if (groupId === 'wifi') return status.wifiState || def.defaultValue;
        return def.defaultValue;
    }

    function statusGroupVisible(groupId) {
        var def = statusGroupDef(groupId);
        if (!def || !def.visibleKey) return true;
        var value = state.statusState ? state.statusState[def.visibleKey] : null;
        return value !== null && value !== undefined && value !== '';
    }

    function statusPathForGroupValue(groupId, value, charging) {
        if (groupId === 'playback') return 'statusConfig.' + value;
        if (groupId === 'bluetooth') {
            return 'statusConfig.' + (value === 'connected' ? 'blConnected' : value === 'connecting' ? 'blConnecting' : 'blDisconnected');
        }
        if (groupId === 'headset') return 'statusConfig.' + (value === 'withoutMic' ? 'headsetWithoutMic' : 'headsetWithMic');
        if (groupId === 'wifi') {
            var index = Math.max(0, Math.min(2, Number(value) || 0));
            var base = activePreviewIsSolar() || !(state.config && state.config.statusConfig && Array.isArray(state.config.statusConfig.wifi))
                ? 'solarConfig.wifi'
                : 'statusConfig.wifi';
            return base + '.' + index;
        }
        if (groupId === 'battery') {
            var level = Math.max(0, Math.min(3, Number(value) || 0));
            return 'statusConfig.' + (charging ? 'batteryCharging.' : 'battery.') + level;
        }
        return '';
    }

    function selectedStatusPathForGroup(groupId) {
        var def = statusGroupDef(groupId);
        if (!def) return '';
        return statusPathForGroupValue(groupId, statusGroupValue(groupId), !!state.statusState.isCharging);
    }

    function refreshAfterStatusChange(path, label) {
        renderStatusEditor();
        mountPreview({ focusAssetId: path, preserveScreen: true })
            .then(function () {
                if (previewToolbar && !previewToolbar.hidden) showPreviewToolbar(previewToolbarAssetId);
            })
            .catch(function () {});
        if (label) toast(label);
    }

    function applyStatusGroupValue(groupId, value, charging) {
        var def = statusGroupDef(groupId);
        if (!def) return;
        var path = statusPathForGroupValue(groupId, value, charging === undefined ? !!state.statusState.isCharging : !!charging);
        if (path && state.assetById[path]) {
            selectAsset(path);
            return;
        }
        if (groupId === 'battery') {
            state.statusState.batteryLevel = Math.max(0, Math.min(3, Number(value) || 0));
            if (charging !== undefined) state.statusState.isCharging = !!charging;
        } else {
            state.statusState[def.visibleKey] = value;
        }
        refreshAfterStatusChange(path, def.label + ' state updated.');
    }

    function setStatusGroupVisible(groupId, visible) {
        var def = statusGroupDef(groupId);
        if (!def || !def.visibleKey) return;
        if (visible) {
            var path = selectedStatusPathForGroup(groupId);
            if (path && state.assetById[path]) selectAsset(path);
            else {
                state.statusState[def.visibleKey] = def.defaultValue;
                refreshAfterStatusChange(path, def.label + ' shown.');
            }
            return;
        }
        state.statusState[def.visibleKey] = null;
        refreshAfterStatusChange(previewToolbarAssetId || state.selectedAssetId, def.label + ' hidden in this preview.');
    }

    function statusShortLabel(groupId) {
        var def = statusGroupDef(groupId);
        return def ? def.short : groupId;
    }

    /* One control block, used in both the floating toolbox and the tray detail.
       The tabs make the three collapsed status groups reachable even when their
       icons are not currently drawn in the player. */
    function buildStatusGroupControls(asset, variant) {
        var groupId = statusGroupForPath(asset && asset.id);
        if (!groupId) return null;
        var def = statusGroupDef(groupId);
        var host = document.createElement('div');
        host.className = 'studio-status-controls' + (variant ? ' is-' + variant : '');

        var tabs = document.createElement('div');
        tabs.className = 'studio-status-tabs';
        tabs.setAttribute('role', 'group');
        tabs.setAttribute('aria-label', 'Status icon groups');
        STATUS_GROUPS.filter(function (group) {
            return !group.solarOnly || activePreviewIsSolar();
        }).forEach(function (group) {
            var tab = document.createElement('button');
            tab.type = 'button';
            tab.className = 'studio-status-tab' + (group.id === groupId ? ' is-active' : '') + (statusGroupVisible(group.id) ? '' : ' is-off');
            tab.setAttribute('aria-pressed', group.id === groupId ? 'true' : 'false');
            tab.title = group.label + (statusGroupVisible(group.id) ? ' · shown in preview' : ' · hidden in preview');
            tab.innerHTML =
                '<i class="fa-solid ' + group.icon + '" aria-hidden="true"></i>' +
                '<span>' + group.short + '</span>';
            tab.addEventListener('click', function () {
                var path = selectedStatusPathForGroup(group.id);
                if (path && state.assetById[path]) selectAsset(path);
                else {
                    state.statusState[group.visibleKey] = group.defaultValue;
                    refreshAfterStatusChange(path);
                }
            });
            tabs.appendChild(tab);
        });
        host.appendChild(tabs);

        var row = document.createElement('div');
        row.className = 'studio-status-state-row';
        var label = document.createElement('span');
        label.textContent = 'State';
        label.className = 'studio-status-state-label';
        var select = document.createElement('select');
        select.className = 'studio-status-state-select';
        select.setAttribute('aria-label', def.label + ' state');
        var current = statusGroupValue(groupId);
        def.options.forEach(function (option) {
            var opt = document.createElement('option');
            opt.value = option[0];
            opt.textContent = option[1];
            select.appendChild(opt);
        });
        select.value = current;
        select.addEventListener('change', function () {
            applyStatusGroupValue(groupId, select.value);
        });
        row.appendChild(label);
        row.appendChild(select);

        if (def.visibleKey) {
            var shown = document.createElement('label');
            shown.className = 'studio-status-shown';
            shown.title = 'Preview only: launcher settings own which status icons are visible.';
            var check = document.createElement('input');
            check.type = 'checkbox';
            check.checked = statusGroupVisible(groupId);
            check.setAttribute('aria-label', 'Show ' + def.label.toLowerCase() + ' icon in preview');
            check.addEventListener('change', function () {
                setStatusGroupVisible(groupId, check.checked);
            });
            var word = document.createElement('span');
            word.textContent = 'Shown';
            shown.appendChild(check);
            shown.appendChild(word);
            row.appendChild(shown);
        } else {
            var chargingLabel = document.createElement('label');
            chargingLabel.className = 'studio-status-shown';
            chargingLabel.title = 'Battery icons swap to the theme\u2019s charging artwork while this is on.';
            var charging = document.createElement('input');
            charging.type = 'checkbox';
            charging.checked = !!state.statusState.isCharging;
            charging.addEventListener('change', function () {
                applyStatusGroupValue('battery', statusGroupValue('battery'), charging.checked);
            });
            var chargingWord = document.createElement('span');
            chargingWord.textContent = 'Charging';
            chargingLabel.appendChild(charging);
            chargingLabel.appendChild(chargingWord);
            row.appendChild(chargingLabel);
        }
        host.appendChild(row);
        return host;
    }

    function applyStatusStateForAsset(path) {
        var patch = statusStatePatchFor(path);
        if (!patch) return false;
        var changed = false;
        Object.keys(patch).forEach(function (key) {
            if (state.statusState[key] !== patch[key]) {
                state.statusState[key] = patch[key];
                changed = true;
            }
        });
        return changed;
    }

    function selectAsset(id, options) {
        if (!id || !state.assetById[id]) return;
        var wasSelected = state.selectedAssetId === id;
        state.selectedAssetId = id;
        var statusChanged = options && options.keepStatus ? false : applyStatusStateForAsset(id);
        if (statusChanged) renderStatusEditor();
        paintAssetSelection();
        revealAssetRow(id);
        if (previewToolbar && !previewToolbar.hidden) showPreviewToolbar(id);
        if (options && options.skipRemount) {
            highlightPreviewAsset(id);
        } else if (statusChanged) {
            /* The preview has to be rebuilt: these states live in the
               simulator, not in the files. */
            mountPreview({ focusAssetId: id })
                .then(function () {
                    renderStatusEditor();
                })
                .catch(function () {});
        } else         if (options && options.reveal) {
            revealAssetContext(id);
        } else {
            highlightPreviewAsset(id);
        }
        /* A selection is not a theme edit, so it does not need a recovery
           write; it still has to survive a reload and the edit-intent modal. */
        scheduleWorkspaceSave(statusChanged ? 650 : 220);
        /* Only a fresh pick brings the card into view on a narrow layout;
           re-selecting the row being edited (a replace, blank or reset) must
           leave the page where the reader is. */
        if (!wasSelected && shouldScrollAssetPanel() && el.assetDetail) {
            el.assetDetail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }

    function previewAssetNodes(path) {
        if (!path || !el.preview) return [];
        /* Row backgrounds are list chrome: one style shared by every row, not
           artwork a row owns. Outlining every row that wears it rang the whole
           menu whenever the reader stepped through it with the arrows, which
           reads as a stray focus stroke. One representative row is enough to
           say where the art lands. */
        if (path === 'itemConfig.itemSelectedBackground' || path === 'menuConfig.menuItemSelectedBackground') {
            var selectedRow = el.preview.querySelector('.y1-tp-row.is-selected');
            if (selectedRow) return [selectedRow];
        }
        if (path === 'itemConfig.itemBackground' || path === 'menuConfig.menuItemBackground') {
            var plainRow = el.preview.querySelector('.y1-tp-row:not(.is-selected)');
            if (plainRow) return [plainRow];
        }
        return Array.prototype.filter.call(
            el.preview.querySelectorAll('[data-theme-asset-path]'),
            function (node) {
                return node.getAttribute('data-theme-asset-path') === path;
            }
        );
    }

    function clearPreviewAssetLink() {
        each(el.preview ? el.preview.querySelectorAll('.is-studio-linked') : [], function (node) {
            node.classList.remove('is-studio-linked');
        });
        each(el.assetList ? el.assetList.querySelectorAll('.is-preview-linked') : [], function (row) {
            row.classList.remove('is-preview-linked');
        });
    }

    function highlightPreviewAsset(path, opts) {
        clearPreviewAssetLink();
        if (!path) return;
        if (!(opts && opts.skipCanvasOutline)) {
            each(previewAssetNodes(path), function (node) {
                node.classList.add('is-studio-linked');
            });
        }
        each(el.assetList ? el.assetList.querySelectorAll('[data-asset-id]') : [], function (row) {
            if (row.getAttribute('data-asset-id') === path) row.classList.add('is-preview-linked');
        });
    }

    /* —— Floating options beside a preview selection ——
       A click in the live preview outlines an asset and opens the tray, but on
       a 720p screen the tray's controls can sit below the fold. The same
       actions ride a compact strip next to the outlined element, always in the
       stage's empty margin so the artwork it edits is never covered. */
    var previewToolbar = null;
    /* A left-hand list row can be edited in two places at once (its selection
       bar and the artwork on the right), so the floating strip carries every
       asset the click landed between, not just the primary one. */
    var previewToolbarCompanions = [];
    var previewToolbarAssetId = '';
    var previewToolbarAnchor = null;
    var previewToolbarRaf = 0;

    function previewToolbarHost() {
        if (previewToolbar) return previewToolbar;
        var stage = document.querySelector('.studio-stage');
        if (!stage) return null;
        previewToolbar = document.createElement('div');
        previewToolbar.className = 'studio-preview-toolbar';
        previewToolbar.id = 'studio-preview-toolbar';
        previewToolbar.setAttribute('role', 'toolbar');
        previewToolbar.setAttribute('aria-label', 'Selected asset options');
        previewToolbar.hidden = true;
        stage.appendChild(previewToolbar);
        window.addEventListener('resize', schedulePreviewToolbarPosition);
        window.addEventListener('scroll', schedulePreviewToolbarPosition, true);
        return previewToolbar;
    }

    function schedulePreviewToolbarPosition() {
        if (!previewToolbar || previewToolbar.hidden || previewToolbarRaf) return;
        previewToolbarRaf = window.requestAnimationFrame(function () {
            previewToolbarRaf = 0;
            positionPreviewToolbar();
        });
    }

    /* Pick the DOM element in the live preview that best represents where the
       user clicked (or the actual right-pane artwork when an icon asset shares
       data-theme-asset-path with both a left-hand menu row and a right-hand
       artwork box). */
    function resolvePreviewToolbarTarget(id, anchor) {
        var nodes = id ? previewAssetNodes(id) : [];
        var chosenNode = null;
        if (anchor && anchor.node && el.preview && el.preview.contains(anchor.node)) {
            var ar = anchor.node.getBoundingClientRect();
            if (ar && ar.width && ar.height) chosenNode = anchor.node;
        }
        if (!chosenNode && nodes.length) {
            var visible = nodes.filter(function (n) {
                var r = n.getBoundingClientRect();
                return r && r.width > 0 && r.height > 0;
            });
            if (visible.length === 1) {
                chosenNode = visible[0];
            } else if (visible.length > 1) {
                if (anchor && typeof anchor.clientX === 'number' && typeof anchor.clientY === 'number') {
                    var bestDist = Infinity;
                    visible.forEach(function (n) {
                        var r = n.getBoundingClientRect();
                        var cx = r.left + r.width / 2;
                        var cy = r.top + r.height / 2;
                        var dx = cx - anchor.clientX;
                        var dy = cy - anchor.clientY;
                        var dist = dx * dx + dy * dy;
                        if (dist < bestDist) {
                            bestDist = dist;
                            chosenNode = n;
                        }
                    });
                }
                if (!chosenNode) {
                    /* Prefer the actual artwork node on the right pane over the
                       left-hand menu row text when an icon shares both slots. */
                    for (var i = 0; i < visible.length; i++) {
                        var cand = visible[i];
                        if (
                            !cand.closest('.y1-tp-row') &&
                            (cand.tagName === 'IMG' ||
                                cand.hasAttribute('data-theme-art-box') ||
                                !!cand.closest('.y1-tp-right, .y1-tp-art, .y1-tp-art-box'))
                        ) {
                            chosenNode = cand;
                            break;
                        }
                    }
                }
                if (!chosenNode) chosenNode = visible[0];
            }
        }
        return chosenNode ? chosenNode.getBoundingClientRect() : null;
    }

    /* Place the floating toolbar strictly OUTSIDE the player preview so it
       never imposes on the artwork being edited:
       - If the selected element sits on the left half of the preview, prefer
         the free stage margin to the LEFT of the player, then RIGHT, then ABOVE/BELOW.
       - If on the right half, prefer RIGHT (staying clear of the inspector panel),
         then LEFT, then ABOVE/BELOW. */
    function positionPreviewToolbar() {
        var host = previewToolbar;
        if (!host || host.hidden) return;
        var anchor = previewToolbarAnchor;
        var elRect = resolvePreviewToolbarTarget(previewToolbarAssetId, anchor);
        var deviceEl = el.preview ? el.preview.querySelector('.y1-tp-device') || el.preview : null;
        var devRect = deviceEl ? deviceEl.getBoundingClientRect() : elRect;
        if (!devRect || !devRect.width || !devRect.height) return;
        var stageEl = document.querySelector('.studio-stage');
        var stageRect = stageEl ? stageEl.getBoundingClientRect() : { left: 0, right: window.innerWidth, top: 64, bottom: window.innerHeight };
        var barEl = document.querySelector('.studio-commandbar');
        var minTop = Math.max(8, barEl ? Math.ceil(barEl.getBoundingClientRect().bottom) + 6 : 68);
        var minLeft = Math.max(8, Math.floor(stageRect.left) + 8);
        var maxRight = Math.min(window.innerWidth - 8, Math.floor(stageRect.right) - 8);
        var maxBottom = window.innerHeight - 8;
        var gap = 12;

        /* For full-canvas layers (wallpapers/masks) whose rect spans the whole
           screen, anchor to the user's actual click coordinates when available. */
        var useClickPoint =
            anchor &&
            typeof anchor.clientX === 'number' &&
            typeof anchor.clientY === 'number' &&
            (!elRect || elRect.width >= devRect.width * 0.72);
        var selCx = useClickPoint
            ? anchor.clientX
            : elRect
              ? elRect.left + elRect.width / 2
              : devRect.left + devRect.width / 2;
        var selCy = useClickPoint
            ? anchor.clientY
            : elRect
              ? elRect.top + elRect.height / 2
              : devRect.top + devRect.height / 2;
        var devMidX = devRect.left + devRect.width / 2;
        var isLeftSide =
            anchor && anchor.preferRight === true
                ? false
                : selCx <= devMidX;

        /* Measure compact side dimensions first. */
        host.classList.add('is-side');
        var sideW = host.offsetWidth || 184;
        var sideH = host.offsetHeight || 76;
        var leftSpace = devRect.left - gap - minLeft;
        var rightSpace = maxRight - (devRect.right + gap);
        var canLeft = leftSpace >= sideW - 4;
        var canRight = rightSpace >= sideW - 4;

        var placed = null;
        if (isLeftSide && canLeft) {
            placed = {
                side: true,
                left: Math.max(minLeft, devRect.left - gap - sideW),
                top: Math.max(minTop, Math.min(maxBottom - sideH, selCy - sideH / 2))
            };
        } else if (!isLeftSide && canRight) {
            placed = {
                side: true,
                left: Math.min(maxRight - sideW, devRect.right + gap),
                top: Math.max(minTop, Math.min(maxBottom - sideH, selCy - sideH / 2))
            };
        } else if (canLeft) {
            placed = {
                side: true,
                left: Math.max(minLeft, devRect.left - gap - sideW),
                top: Math.max(minTop, Math.min(maxBottom - sideH, selCy - sideH / 2))
            };
        } else if (canRight) {
            placed = {
                side: true,
                left: Math.min(maxRight - sideW, devRect.right + gap),
                top: Math.max(minTop, Math.min(maxBottom - sideH, selCy - sideH / 2))
            };
        }

        if (!placed) {
            /* Narrow horizontal space: switch to horizontal strip strictly above or below device. */
            host.classList.remove('is-side');
            var barW = host.offsetWidth || 260;
            var barH = host.offsetHeight || 44;
            var centerLeft = Math.max(8, Math.min(window.innerWidth - barW - 8, devMidX - barW / 2));
            var aboveTop = devRect.top - gap - barH;
            var belowTop = devRect.bottom + gap;
            if (aboveTop >= minTop) {
                placed = { side: false, left: centerLeft, top: aboveTop };
            } else if (belowTop + barH <= maxBottom) {
                placed = { side: false, left: centerLeft, top: belowTop };
            } else {
                placed = { side: false, left: centerLeft, top: Math.max(minTop, Math.min(maxBottom - barH, aboveTop)) };
            }
        } else {
            host.classList.toggle('is-side', !!placed.side);
        }

        host.style.left = Math.round(placed.left) + 'px';
        host.style.top = Math.round(placed.top) + 'px';
    }

    function renderPreviewToolbar() {
        var host = previewToolbarHost();
        var asset = previewToolbarAssetId ? state.assetById[previewToolbarAssetId] : null;
        if (!host) return;
        if (!asset || state.mode !== 'edit') {
            host.hidden = true;
            return;
        }
        host.innerHTML = '';
        var toolbarIds = [asset.id];
        previewToolbarCompanions.forEach(function (companionId) {
            if (companionId && companionId !== asset.id && state.assetById[companionId]) toolbarIds.push(companionId);
        });
        host.classList.toggle('has-groups', toolbarIds.length > 1);
        var head = document.createElement('span');
        head.className = 'studio-preview-toolbar-head';
        var blank = asset.placeholder || asset.empty || !String(asset.value || '').trim();
        var thumb = document.createElement('span');
        thumb.className = 'studio-preview-toolbar-thumb' + (blank ? ' is-blank' : '');
        if (!blank && asset.url && asset.kind === 'image' && !asset.missingFile) {
            var thumbImg = document.createElement('img');
            thumbImg.alt = '';
            thumbImg.src = asset.url;
            thumb.appendChild(thumbImg);
        } else {
            thumb.innerHTML =
                '<i class="fa-solid ' +
                (blank ? 'fa-plus' : asset.kind === 'font' ? 'fa-font' : 'fa-image') +
                '" aria-hidden="true"></i>';
        }
        head.appendChild(thumb);
        var copy = document.createElement('span');
        copy.className = 'studio-preview-toolbar-copy';
        var name = document.createElement('strong');
        name.textContent = previewHitLabel(toolbarIds[0]) || asset.label;
        name.title = toolbarIds
            .map(function (id) {
                var a = state.assetById[id];
                return a ? a.label + (a.value ? ' · ' + assetFileLabel(a) : '') : '';
            })
            .filter(Boolean)
            .join('\n');
        var meta = document.createElement('span');
        meta.className = 'studio-preview-toolbar-meta';
        meta.textContent = (blank ? 'Blank slot' : assetFileLabel(asset)) + (toolbarIds.length > 1 ? ' · +' + (toolbarIds.length - 1) : '');
        copy.appendChild(name);
        copy.appendChild(meta);
        head.appendChild(copy);
        var close = document.createElement('button');
        close.type = 'button';
        close.className = 'studio-preview-toolbar-close';
        close.setAttribute('aria-label', 'Hide these options');
        close.title = 'Hide these options';
        close.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
        close.addEventListener('click', function () {
            hidePreviewToolbar();
        });
        head.appendChild(close);

        host.appendChild(head);

        if (toolbarIds.length > 1) {
            var related = document.createElement('div');
            related.className = 'studio-preview-toolbar-related';
            var relatedLabel = document.createElement('span');
            relatedLabel.textContent = 'Also';
            relatedLabel.className = 'studio-preview-toolbar-related-label';
            related.appendChild(relatedLabel);
            toolbarIds.slice(1).forEach(function (relatedId) {
                var relatedAsset = state.assetById[relatedId];
                if (!relatedAsset) return;
                var chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'studio-preview-toolbar-chip';
                chip.textContent = relatedAsset.label;
                chip.title = 'Edit ' + relatedAsset.label + ' instead';
                chip.addEventListener('click', function () {
                    selectAsset(relatedAsset.id, { reveal: true });
                });
                related.appendChild(chip);
            });
            host.appendChild(related);
        }

        var statusControls = buildStatusGroupControls(asset, 'toolbar');
        if (statusControls) host.appendChild(statusControls);

        var actions = document.createElement('div');
        actions.className = 'studio-preview-toolbar-actions';
        var importLabel = asset.kind === 'font' ? 'Replace font' : blank ? 'Add image' : 'Replace image';
        var primary = document.createElement('button');
        primary.type = 'button';
        primary.className = 'studio-preview-toolbar-primary';
        primary.setAttribute('data-toolbar-action', 'import');
        primary.title = 'Replace the file for ' + asset.label;
        primary.innerHTML =
            '<i class="fa-solid ' +
            (blank ? 'fa-plus' : 'fa-images') +
            '" aria-hidden="true"></i><span>' +
            importLabel +
            '</span>';
        primary.addEventListener('click', function () {
            runAssetAction('import', asset.id);
        });
        actions.appendChild(primary);

        var secondary = document.createElement('div');
        secondary.className = 'studio-preview-toolbar-secondary';
        var shortLabels = { theme: 'Theme', save: 'Save', paste: 'Paste', blank: 'Blank', reset: 'Reset' };
        assetActionSpecs(asset).forEach(function (action) {
            if (action[0] === 'import') return;
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'studio-preview-toolbar-btn';
            button.setAttribute('data-toolbar-action', action[0]);
            button.setAttribute('aria-label', action[2]);
            button.title = action[2];
            button.innerHTML =
                '<i class="fa-solid ' +
                action[1] +
                '" aria-hidden="true"></i><span>' +
                (shortLabels[action[0]] || action[0]) +
                '</span>';
            if (action[0] === 'paste' && asset.kind !== 'image') button.disabled = true;
            button.addEventListener('click', function () {
                runAssetAction(action[0], asset.id);
                if (action[0] === 'reset' || action[0] === 'blank') hidePreviewToolbar();
            });
            secondary.appendChild(button);
        });
        if (secondary.children.length) actions.appendChild(secondary);
        host.appendChild(actions);

        if (blank) {
            var note = document.createElement('p');
            note.className = 'studio-preview-toolbar-note';
            note.textContent =
                'Blank slot. Add art, or use a status group above to bring an icon back into the preview.';
            host.appendChild(note);
        }
        host.hidden = false;
        document.dispatchEvent(new CustomEvent('studio-preview-toolbar-shown'));
        positionPreviewToolbar();
    }

    function syncToolbarStripButton(isOpen) {
        var api = el.preview ? el.preview._y1TpApi : null;
        if (api && typeof api.setOptionsToggleState === 'function') {
            try {
                api.setOptionsToggleState(!!isOpen);
            } catch (e) {}
        }
    }

    function showPreviewToolbar(id, anchor, companions) {
        if (!id || !state.assetById[id]) return;
        if (anchor !== undefined) {
            previewToolbarAnchor = anchor;
        } else if (id !== previewToolbarAssetId) {
            previewToolbarAnchor = null;
        }
        previewToolbarAssetId = id;
        if (companions !== undefined) {
            previewToolbarCompanions = (Array.isArray(companions) ? companions : []).filter(function (companionId) {
                return !!companionId && companionId !== id && !!state.assetById[companionId];
            });
        }
        renderPreviewToolbar();
        syncToolbarStripButton(!!(previewToolbar && !previewToolbar.hidden));
    }

    function hidePreviewToolbar() {
        previewToolbarAssetId = '';
        previewToolbarAnchor = null;
        previewToolbarCompanions = [];
        if (previewToolbar) previewToolbar.hidden = true;
        syncToolbarStripButton(false);
    }

    function togglePreviewToolbar() {
        if (previewToolbar && !previewToolbar.hidden) {
            hidePreviewToolbar();
            return false;
        }
        if (!state.meta) {
            toast('Open a theme first.');
            return false;
        }
        if (state.mode !== 'edit') setMode('edit');
        var id = state.selectedAssetId;
        if (!id || !state.assetById[id]) {
            toast('Select an element in the preview first.');
            return false;
        }
        showPreviewToolbar(id);
        /* The strip sits beside the preview; it must not re-centre the tray
           while the reader is working in it. */
        focusTrayAsset(id, { scroll: false });
        return true;
    }

    function ensureAssetTrayOpen(id) {
        var asset = id ? state.assetById[id] : null;
        if (asset && asset.section) {
            state.openTrays['asset:' + asset.section] = true;
        }
    }

    /* The floating strip already sits beside the artwork on a wide layout, so
       selecting in the preview must not drag the asset tray into view there —
       the reader can act without leaving the preview. Only the narrow layout,
       where the strip would cover the player, has to bring the row on screen. */
    function trayAutoScrollAllowed() {
        return window.matchMedia('(max-width: 940px)').matches;
    }

    function focusTrayAsset(id, focusOpts) {
        var scrollToRow = (!focusOpts || focusOpts.scroll !== false) && trayAutoScrollAllowed();
        window.setTimeout(function () {
            if (!el.assetList) return;
            var row = null;
            var fallback = null;
            each(el.assetList.querySelectorAll('[data-asset-id]'), function (candidate) {
                if (candidate.getAttribute('data-asset-id') !== id) return;
                if (!fallback) fallback = candidate;
                if (!row && !candidate.closest('.studio-related')) row = candidate;
            });
            row = row || fallback;
            if (!row) return;
            /* A collapsed tray hides its rows, so a jump into one has to open
               it first or the scroll has nothing to land on. */
            var tray = row.closest('details');
            if (tray && !tray.open) {
                tray.open = true;
                ensureAssetTrayOpen(id);
            }
            var related =
                row.nextElementSibling && row.nextElementSibling.classList.contains('studio-related')
                    ? row.nextElementSibling
                    : row.parentElement
                      ? row.parentElement.querySelector('.studio-related')
                      : null;
            var target = related && related.previousElementSibling ? related.previousElementSibling : row;
            try {
                /* Scroll only the asset tray container directly so clicking the
                   live preview never yanks the whole page or hides the Edit bar. */
                var list = el.assetList;
                var listRect = list.getBoundingClientRect();
                var targetRect = target.getBoundingClientRect();
                /* A row that is partly scrolled into view is still where the
                   reader left it: only pull the tray when it is fully out. */
                var alreadyVisible =
                    scrollToRow === false ||
                    (listRect.height > 0 &&
                        targetRect.height > 0 &&
                        targetRect.bottom > listRect.top + 4 &&
                        targetRect.top < listRect.bottom - 4);
                /* Replacing or blanking a file rebuilds the tray and re-runs this
                   focus pass; when the row has not moved there is nothing to
                   scroll, and re-centring it would snatch the reader's place. */
                if (alreadyVisible) {
                    row.focus({ preventScroll: true });
                    return;
                }
                if (listRect.height > 0 && targetRect.height > 0) {
                    var offsetTop = list.scrollTop + (targetRect.top - listRect.top);
                    var nextTop = related
                        ? offsetTop - 6
                        : offsetTop - Math.max(6, (list.clientHeight - targetRect.height) / 2);
                    list.scrollTop = Math.max(0, nextTop);
                }
                /* If the user had scrolled the inspector panel down to Colours
                   or Masks, gently bring the asset tray itself back into view. */
                var trayBox = list.getBoundingClientRect();
                if (trayBox.bottom < 80 || trayBox.top > window.innerHeight - 80) {
                    list.scrollIntoView({ behavior: 'auto', block: 'nearest' });
                }
                row.focus({ preventScroll: true });
            } catch (e) {}
        }, 40);
    }

    /* A colour is not a file in the asset list, so clicking the status text or
       the bar itself opens the strip around it instead: every status icon plus
       the two colours that paint the bar, with nothing simulated changing. */
    function revealColorPath(path) {
        if (!path) return false;
        setMode('edit');
        renderColorEditor();
        var row = el.colorEditor
            ? el.colorEditor.querySelector('[data-color-path="' + String(path).replace(/"/g, '\\"') + '"]')
            : null;
        if (!row) return false;
        var group = row.closest('details');
        if (group) group.open = true;
        each(el.colorEditor.querySelectorAll('.studio-color-row.is-focused'), function (oldRow) {
            oldRow.classList.remove('is-focused');
        });
        row.classList.add('is-focused');
        row.scrollIntoView({ block: 'center', behavior: 'smooth' });
        var picker = row.querySelector('input[type="color"]');
        if (picker) picker.focus({ preventScroll: true });
        toast((row.querySelector('label') || {}).textContent + ' — colour ready to edit.');
        return true;
    }

    function revealStatusColors() {
        var anchor = state.assetById.fontFamily ? 'fontFamily' : '';
        if (!anchor) {
            [
                'statusConfig.playing',
                'statusConfig.pause',
                'statusConfig.stop',
                'statusConfig.battery.3',
                'statusConfig.battery.2',
                'statusConfig.battery.1',
                'statusConfig.battery.0'
            ].some(function (id) {
                if (state.assetById[id]) {
                    anchor = id;
                    return true;
                }
                return false;
            });
        }
        if (!anchor) return false;
        setMode('edit');
        ensureAssetTrayOpen(anchor);
        if (!assetMatchesFilter(state.assetById[anchor], state.assetFilter)) {
            state.assetFilter = 'all';
        }
        setRelatedAssets(
            anchor,
            statusStripIds(anchor),
            anchor === 'fontFamily' ? 'Text colours and the status bar' : 'Status bar icons and the font'
        );
        selectAsset(anchor, { keepStatus: true });
        focusTrayAsset(anchor);
        return true;
    }

    function revealAssetInEdit(id, options) {
        var asset = state.assetById[id];
        if (!asset) return false;
        setMode('edit');
        ensureAssetTrayOpen(id);
        if (!assetMatchesFilter(asset, state.assetFilter)) {
            state.assetFilter = 'all';
        }
        var anchor = options && options.toolbarAnchor ? options.toolbarAnchor : null;
        var masks = screenMaskIdsAt(anchor);
        function withMasks(list) {
            var out = (Array.isArray(list) ? list : []).slice();
            masks.forEach(function (maskId) {
                if (maskId !== id && out.indexOf(maskId) === -1) out.push(maskId);
            });
            return out;
        }
        if (id === 'fontFamily') {
            setRelatedAssets(id, [], 'Text colours');
        } else if (/^statusConfig\./.test(id)) {
            setRelatedAssets(id, statusStripIds(id), 'Status bar icons and the font');
        } else if (options && options.related === false) {
            clearRelatedAssets();
        } else if (options && Array.isArray(options.relatedIds)) {
            setRelatedAssets(
                id,
                withMasks(options.relatedIds),
                options.relatedTitle || '',
                options.relatedColorAnchor || id
            );
        } else {
            setRelatedAssets(id, null, (options && options.relatedTitle) || '', (options && options.relatedColorAnchor) || id);
        }
        selectAsset(id);
        focusTrayAsset(id);
        showPreviewToolbar(id, anchor, withMasks(options && options.toolbarIds ? options.toolbarIds : []));
        return true;
    }

    /* A screen's background is more than the wallpaper: on Home and Settings a
       mask sits over it to clear the menu area. Neither is reachable by pointer,
       because both are painted under the menu layer, so a click on the flat part
       of the preview asks the simulator which slots draw this screen and pins
       them into the tray together. */
    function screenAssetIds() {
        var api = el.preview ? el.preview._y1TpApi : null;
        if (!api || typeof api.screenAssets !== 'function') return [];
        var ids = [];
        try {
            ids = api.screenAssets() || [];
        } catch (e) {
            return [];
        }
        return ids.filter(function (id) {
            return !!state.assetById[id];
        });
    }

    function revealScreenAssets(focusPath, toolbarAnchor) {
        var ids = screenAssetIds();
        if (!ids.length) return false;
        /* The caller may know which of the two layers the pointer is over:
           the transparent parts of a mask are the wallpaper showing through. */
        var anchor = ids[0];
        if (focusPath) {
            for (var i = 0; i < ids.length; i++) {
                if (ids[i] === focusPath) {
                    anchor = ids[i];
                    break;
                }
            }
        }
        setMode('edit');
        ensureAssetTrayOpen(anchor);
        var filtered = ids.some(function (id) {
            return !assetMatchesFilter(state.assetById[id], state.assetFilter);
        });
        if (filtered) state.assetFilter = 'all';
        state.selectedAssetId = anchor;
        var related = ids.filter(function (id) {
            return id !== anchor;
        });
        setRelatedAssets(ids.length > 1 ? anchor : '', related, 'Background and mask on this screen');
        selectAsset(anchor);
        focusTrayAsset(anchor);
        showPreviewToolbar(anchor, toolbarAnchor || null);
        return true;
    }

    function previewAssetPathFromEvent(event) {
        var target = event && event.target;
        if (!target || !target.closest || !el.preview || !el.preview.contains(target)) return '';
        var node = target.closest('[data-theme-asset-path]');
        if (!node || !el.preview.contains(node)) return '';
        return node.getAttribute('data-theme-asset-path') || '';
    }

    /* True when the tapped asset sits inside a menu row of the simulated screen
       (the item list on the left), false for the artwork drawn beside it. */
    function previewEventInMenuRow(event) {
        var target = event && event.target;
        if (!target || !target.closest || !el.preview || !el.preview.contains(target)) return false;
        var node = target.closest('[data-theme-asset-path]');
        if (!node) return false;
        if (node.closest('.y1-tp-row')) return true;
        /* Menu and settings lists are plain divs; the artwork beside them is an
           image, and the wallpaper is a div that owns no item assets. */
        return node.tagName !== 'IMG' && !node.classList.contains('y1-tp-wallpaper');
    }

    function previewHitLabel(path) {
        if (!path) return '';
        if (state.assetById[path] && state.assetById[path].label) {
            return state.assetById[path].label;
        }
        if (path === 'statusConfig.statusBarColor') return 'Status bar colour';
        if (path === 'statusConfig.statusTextColor') return 'Status bar text colour';
        if (path === 'playerConfig.progressColor') return 'Progress slider fill';
        if (path === 'playerConfig.progressBackgroundColor') return 'Progress slider background';
        if (path === 'playerConfig.progressTextColor') return 'Progress slider text';
        return '';
    }

    /* Alpha-aware layered hit-test inside the live preview screen:
       clicking or hovering 100% transparent pixels on an asset (icon, arrow,
       status icon, overlay mask) falls through to whichever visible asset lies
       behind it (e.g. mask -> wallpaper). */
    function resolvePreviewHit(event) {
        var target = event && event.target;
        if (!target || !target.closest || !el.preview || !el.preview.contains(target)) return null;
        if (target.closest('[data-y1act], .y1-tp-control-strip, .y1-tp-wheel, .y1-tp-wheel-collapse')) return null;
        var canvas = target.closest('.y1-tp-canvas');
        if (!canvas) return null;
        var api = el.preview._y1TpApi;
        if (api && typeof api.assetAtPoint === 'function' && isFinite(event.clientX) && isFinite(event.clientY)) {
            var hit = api.assetAtPoint(event.clientX, event.clientY);
            if (hit && hit.path) return hit;
        }
        var fallbackPath = previewAssetPathFromEvent(event);
        if (fallbackPath) {
            var fallbackNode = target.closest('[data-theme-asset-path]');
            var fallbackInRow = previewEventInMenuRow(event);
            var fallbackRow = fallbackNode ? fallbackNode.closest('.y1-tp-row') : null;
            var fallbackIsRowImg = !!(fallbackNode && fallbackNode.tagName === 'IMG' && fallbackRow);
            return {
                path: fallbackPath,
                node: fallbackNode,
                inMenuRow: fallbackInRow,
                isRowImage: fallbackIsRowImg,
                isMenuItemText: !!(fallbackInRow && !fallbackIsRowImg),
                isSelectedRow: !!(fallbackRow && fallbackRow.classList.contains('is-selected')),
                isRightIcon: !!(
                    !fallbackInRow &&
                    fallbackNode &&
                    fallbackNode.tagName === 'IMG' &&
                    /^(?:homePageConfig|settingConfig|fileConfig|solarConfig)\./.test(fallbackPath)
                ),
                rowIconPath: fallbackRow ? fallbackRow.getAttribute('data-theme-row-icon-path') || '' : '',
                isScreenLayer: false
            };
        }
        return null;
    }

    /* Map a live preview hit to its primary tray asset + suggested related assets:
       - Clicking a selected left menu row selects Item selected background, with
         that row's icon, Item background, and Item right arrow suggested nearby.
       - Clicking an unselected left menu row selects Item background, with that
         row's icon, Item selected background, and Item right arrow suggested nearby.
       - Clicking the icon on the right selects the icon asset, with Item selected
         background, Item background, and Item right arrow suggested nearby.
       - Clicking the right arrow selects Item right arrow, with Item selected
         background, Item background, and that row's icon suggested nearby. */
    /* The Home and Settings masks sit under the menu list, so their opaque
       pixels are exactly where a pointer hits a row instead. Offering the mask
       with the row's own artwork is the only reliable way to reach it: without
       this, a mask whose coverage is only the menu area could not be selected
       from the preview at all. */
    function screenMaskIds() {
        var api = el.preview ? el.preview._y1TpApi : null;
        if (!api || typeof api.screenAssets !== 'function') return [];
        var ids = [];
        try {
            ids = api.screenAssets() || [];
        } catch (e) {
            return [];
        }
        return ids.filter(function (id) {
            if (!/^(?:desktopMask|settingMask)$/.test(id)) return false;
            var asset = state.assetById[id];
            /* A slot the Studio backfilled with the transparent placeholder is
               not a mask the theme defines, so the suggested assets stay as
               they were: there is no overlay to offer. */
            return !!asset && !asset.placeholder && !asset.empty && !isMissingAsset(asset);
        });
    }

    /* A mask only belongs in the suggestions when its pixels actually sit under
       the click. An icon floating over transparency is not overlaid by
       anything, so offering the mask there would fight the reader instead of
       helping: the toolbar stays a one-asset edit in that case. */
    function screenMaskIdsAt(anchor) {
        if (!anchor || typeof anchor.clientX !== 'number' || typeof anchor.clientY !== 'number') return [];
        var api = el.preview ? el.preview._y1TpApi : null;
        if (!api || typeof api.maskAlphaAt !== 'function') return [];
        var alpha = null;
        try {
            alpha = api.maskAlphaAt(anchor.clientX, anchor.clientY);
        } catch (e) {
            return [];
        }
        if (!(alpha > 0)) return [];
        return screenMaskIds();
    }

    function resolvePreviewAction(hit) {
        if (!hit || !hit.path) return null;
        var path = hit.path;
        var isLeftRowText = !!(hit.isMenuItemText || (hit.inMenuRow && !hit.isRowImage));
        var isRightIcon = !!(
            hit.isRightIcon ||
            (!hit.inMenuRow && !hit.isScreenLayer && /^(?:homePageConfig|settingConfig|fileConfig|solarConfig)\./.test(path))
        );

        if (isLeftRowText) {
            var isUnselectedRow = hit.isSelectedRow === false;
            var primaryBg = isUnselectedRow
                ? state.assetById['itemConfig.itemBackground']
                    ? 'itemConfig.itemBackground'
                    : state.assetById['menuConfig.menuItemBackground']
                      ? 'menuConfig.menuItemBackground'
                      : state.assetById['itemConfig.itemSelectedBackground']
                        ? 'itemConfig.itemSelectedBackground'
                        : path
                : state.assetById['itemConfig.itemSelectedBackground']
                  ? 'itemConfig.itemSelectedBackground'
                  : state.assetById['menuConfig.menuItemSelectedBackground']
                    ? 'menuConfig.menuItemSelectedBackground'
                    : path;
            var companionBg =
                primaryBg === 'itemConfig.itemBackground'
                    ? 'itemConfig.itemSelectedBackground'
                    : 'itemConfig.itemBackground';
            var iconId =
                hit.rowIconPath && state.assetById[hit.rowIconPath]
                    ? hit.rowIconPath
                    : path !== primaryBg && state.assetById[path]
                      ? path
                      : '';
            var rowRelated = [];
            var rowBluetoothPartner = bluetoothCounterpartId(iconId);
            if (iconId) {
                rowRelated.push(iconId);
                if (rowBluetoothPartner && state.assetById[rowBluetoothPartner]) {
                    rowRelated.push(rowBluetoothPartner);
                }
                var iconStem = toggleStem(iconId);
                if (iconStem) {
                    state.assets.forEach(function (asset) {
                        if (asset.id !== iconId && toggleStem(asset.id) === iconStem) rowRelated.push(asset.id);
                    });
                }
            }
            rowRelated.push(companionBg, 'itemConfig.itemRightArrow', 'fontFamily');
            var iconLabel = iconId ? previewHitLabel(iconId) : '';
            var primaryLabel = previewHitLabel(primaryBg) || 'Item selected background';
            var companionLabel = previewHitLabel(companionBg) || 'Item background';
            var hasCompanionBg = !!state.assetById[companionBg];
            var hoverLabel =
                hasCompanionBg && companionBg !== primaryBg
                    ? primaryLabel + ' + ' + companionLabel
                    : primaryLabel;
            return {
                primaryId: primaryBg,
                canvasHighlightPath: path,
                relatedIds: rowRelated,
                relatedTitle: iconLabel ? 'Related to “' + iconLabel + '”' : 'Related list item assets',
                relatedColorAnchor: iconId || primaryBg,
                /* A row owns both backgrounds at once: the bar showing on the
                   row and the background behind the other rows. Carry both in
                   the tray and the floating strip, alongside the row's art. */
                toolbarIds: [primaryBg]
                    .concat(hasCompanionBg ? [companionBg] : [])
                    .concat(iconId ? [iconId] : [])
                    .concat(rowBluetoothPartner && state.assetById[rowBluetoothPartner] ? [rowBluetoothPartner] : []),
                tooltip: hoverLabel + (iconLabel ? ' (with ' + iconLabel + ')' : '') + ' — click to edit'
            };
        }

        if (isRightIcon && state.assetById[path]) {
            var iconRelated = [
                'itemConfig.itemSelectedBackground',
                'itemConfig.itemBackground',
                'itemConfig.itemRightArrow'
            ];
            var rightBluetoothPartner = bluetoothCounterpartId(path);
            if (rightBluetoothPartner && state.assetById[rightBluetoothPartner]) {
                iconRelated.push(rightBluetoothPartner);
            }
            var rightStem = toggleStem(path);
            if (rightStem) {
                state.assets.forEach(function (asset) {
                    if (asset.id !== path && toggleStem(asset.id) === rightStem) iconRelated.push(asset.id);
                });
            }
            iconRelated.push('fontFamily');
            var rightLabel = previewHitLabel(path);
            return {
                primaryId: path,
                canvasHighlightPath: path,
                relatedIds: iconRelated,
                relatedTitle: rightBluetoothPartner
                    ? 'Bluetooth — Y1 Home & Y2 Settings'
                    : 'Item backgrounds, arrow & related assets',
                relatedColorAnchor: path,
                toolbarIds: [path].concat(
                    rightBluetoothPartner && state.assetById[rightBluetoothPartner] ? [rightBluetoothPartner] : []
                ),
                tooltip: rightLabel ? rightLabel + ' — click to edit' : 'Click to edit this icon'
            };
        }

        if (path === 'itemConfig.itemRightArrow' && state.assetById[path]) {
            var arrowRelated = ['itemConfig.itemSelectedBackground', 'itemConfig.itemBackground'];
            var arrowIconId = hit.rowIconPath && state.assetById[hit.rowIconPath] ? hit.rowIconPath : '';
            if (arrowIconId) {
                arrowRelated.push(arrowIconId);
                var arrowStem = toggleStem(arrowIconId);
                if (arrowStem) {
                    state.assets.forEach(function (asset) {
                        if (asset.id !== arrowIconId && toggleStem(asset.id) === arrowStem) arrowRelated.push(asset.id);
                    });
                }
            }
            arrowRelated.push('fontFamily');
            var arrowIconLabel = arrowIconId ? previewHitLabel(arrowIconId) : '';
            return {
                primaryId: path,
                canvasHighlightPath: path,
                relatedIds: arrowRelated,
                relatedTitle: arrowIconLabel
                    ? 'Item backgrounds & “' + arrowIconLabel + '”'
                    : 'Item selected background & related assets',
                relatedColorAnchor: arrowIconId || path,
                tooltip: 'Item right arrow — click to edit'
            };
        }

        return {
            primaryId: path,
            canvasHighlightPath: path,
            relatedIds: null,
            relatedTitle: '',
            relatedColorAnchor: path,
            tooltip: previewHitLabel(path) ? previewHitLabel(path) + ' — click to edit' : 'Click to edit this theme asset'
        };
    }

    function activatePreviewHit(event) {
        var hit = resolvePreviewHit(event);
        if (!hit || !hit.path) return false;
        var path = hit.path;
        if (!state.assetById[path] && /^statusConfig\.[A-Za-z]+Colou?r$/.test(path)) {
            event.preventDefault();
            event.stopPropagation();
            revealStatusColors();
            return true;
        }
        if (!state.assetById[path] && /^(?:statusConfig|playerConfig)\.[A-Za-z]+Colou?r$/.test(path)) {
            event.preventDefault();
            event.stopPropagation();
            if (revealColorPath(path)) return true;
            revealStatusColors();
            return true;
        }
        var clickAnchor = {
            node: hit.node || null,
            clientX: typeof event.clientX === 'number' ? event.clientX : null,
            clientY: typeof event.clientY === 'number' ? event.clientY : null,
            preferRight: !!hit.isRightIcon
        };
        if (hit.isScreenLayer) {
            if (!revealScreenAssets(path, clickAnchor)) return false;
            event.preventDefault();
            event.stopPropagation();
            return true;
        }
        var action = resolvePreviewAction(hit);
        if (!action || !state.assetById[action.primaryId]) return false;
        event.preventDefault();
        event.stopPropagation();
        revealAssetInEdit(action.primaryId, {
            relatedIds: action.relatedIds,
            relatedTitle: action.relatedTitle,
            relatedColorAnchor: action.relatedColorAnchor,
            toolbarAnchor: clickAnchor,
            toolbarIds: action.toolbarIds
        });
        return true;
    }

    function setupPreviewAssetFocus() {
        if (!el.preview) return;
        var hoverRaf = 0;
        var lastHoverEvent = null;
        var lastHoverKey = '';

        function clearPreviewHover() {
            if (hoverRaf) {
                window.cancelAnimationFrame(hoverRaf);
                hoverRaf = 0;
            }
            lastHoverEvent = null;
            lastHoverKey = '';
            clearPreviewAssetLink();
            var canvas = el.preview ? el.preview.querySelector('.y1-tp-canvas') : null;
            if (canvas) {
                canvas.removeAttribute('title');
                canvas.removeAttribute('data-tip');
            }
            document.dispatchEvent(new CustomEvent('studio-canvas-tip-updated', { detail: { text: '' } }));
        }

        el.preview.addEventListener('pointermove', function (event) {
            if (isCapturingThumbs || (event.pointerType && event.pointerType !== 'mouse')) return;
            lastHoverEvent = event;
            if (hoverRaf) return;
            hoverRaf = window.requestAnimationFrame(function () {
                hoverRaf = 0;
                var ev = lastHoverEvent;
                if (!ev || isCapturingThumbs) return;
                var canvas = el.preview ? el.preview.querySelector('.y1-tp-canvas') : null;
                var hit = resolvePreviewHit(ev);
                if (!hit || !hit.path) {
                    if (lastHoverKey) clearPreviewHover();
                    return;
                }
                var action = resolvePreviewAction(hit);
                var primaryId = action ? action.primaryId : hit.path;
                if (!state.assetById[primaryId] && !/^statusConfig\.[A-Za-z]+Color$/.test(hit.path)) {
                    if (lastHoverKey) clearPreviewHover();
                    return;
                }
                var tipText = (action && action.tooltip) || 'Click to edit this theme asset';
                var toolbarNamesIt =
                    previewToolbar &&
                    !previewToolbar.hidden &&
                    previewToolbarAssetId &&
                    previewToolbarAssetId === primaryId;
                var hoverKey =
                    primaryId +
                    '|' +
                    hit.path +
                    '|' +
                    (hit.isScreenLayer ? '1' : '0') +
                    '|' +
                    (hit.isMenuItemText ? '1' : '0') +
                    '|' +
                    (hit.isSelectedRow === false ? '0' : '1');
                if (hoverKey !== lastHoverKey) {
                    lastHoverKey = hoverKey;
                    clearPreviewAssetLink();
                    if (state.assetById[primaryId]) {
                        if (!hit.isScreenLayer) {
                            if ((hit.isMenuItemText || hit.isRightIcon) && hit.node && el.preview.contains(hit.node)) {
                                hit.node.classList.add('is-studio-linked');
                            } else {
                                each(previewAssetNodes(action ? action.canvasHighlightPath : primaryId), function (node) {
                                    node.classList.add('is-studio-linked');
                                });
                            }
                        }
                        each(el.assetList ? el.assetList.querySelectorAll('[data-asset-id]') : [], function (row) {
                            if (row.getAttribute('data-asset-id') === primaryId) row.classList.add('is-preview-linked');
                        });
                    }
                    if (canvas) {
                        canvas.removeAttribute('title');
                        if (toolbarNamesIt) canvas.removeAttribute('data-tip');
                        else canvas.setAttribute('data-tip', tipText);
                    }
                }
                document.dispatchEvent(
                    new CustomEvent('studio-canvas-tip-updated', {
                        detail: { text: toolbarNamesIt ? '' : tipText, x: ev.clientX, y: ev.clientY }
                    })
                );
            });
        });

        el.preview.addEventListener('pointerleave', function () {
            if (isCapturingThumbs) return;
            clearPreviewHover();
        });

        el.preview.addEventListener('click', function (event) {
            activatePreviewHit(event);
        });

        el.preview.addEventListener('contextmenu', function (event) {
            activatePreviewHit(event);
        });
    }

    /* A font row in the tray shows a type sample in the theme's own face, so
       swapping a font is a choice you make by looking at it rather than by
       reading the file name. */
    var fontSampleCounter = 0;
    /* One loaded face per font file: the detail pane re-renders on every
       selection, and a second load of the same file is wasted work. */
    var fontSampleFamilies = Object.create(null);

    function paintFontSample(host, url) {
        if (!host || !url) return;
        var ready = fontSampleFamilies[url];
        if (ready) {
            host.style.fontFamily = '"' + ready + '", inherit';
            return;
        }
        if (typeof FontFace !== 'function' || !document.fonts) return;
        fontSampleCounter += 1;
        var family = 'studio-sample-' + fontSampleCounter;
        var face;
        try {
            face = new FontFace(family, 'url("' + String(url).replace(/"/g, '%22') + '")');
        } catch (err) {
            return;
        }
        face
            .load()
            .then(function (loaded) {
                try {
                    document.fonts.add(loaded);
                } catch (err) {
                    return;
                }
                fontSampleFamilies[url] = family;
                if (host.isConnected) host.style.fontFamily = '"' + family + '", inherit';
            })
            .catch(function () {
                /* An unreadable font file leaves the sample in the page font,
                   which is still a usable comparison. */
            });
    }

    function updateAssetDetail() {
        if (!el.assetDetail) return;
        var asset = state.selectedAssetId ? state.assetById[state.selectedAssetId] : null;
        el.assetDetail.hidden = !asset;
        if (!asset) return;
        var status = assetStatus(asset);
        el.assetSection.textContent = asset.section;
        el.assetName.textContent = asset.label;
        el.assetPath.textContent = asset.placeholder ? 'Blank (transparent.png placeholder)' : asset.value || 'Blank';
        el.assetStatus.textContent = status.label;
        el.assetStatus.setAttribute('data-state', status.key);
        var nameHost = el.assetName.parentElement;
        var titleRow = nameHost.classList.contains('studio-asset-title-row') ? nameHost : null;
        if (!titleRow) {
            titleRow = document.createElement('span');
            titleRow.className = 'studio-asset-title-row';
            nameHost.insertBefore(titleRow, el.assetName);
            titleRow.appendChild(el.assetName);
        }
        var detailSwitch = titleRow.querySelector('.studio-asset-switch-toggle');
        if (!detailSwitch) {
            detailSwitch = assetSwitchButton(asset.id, asset.section);
            titleRow.appendChild(detailSwitch);
        }
        detailSwitch.setAttribute('data-asset-switch', asset.id);
        detailSwitch.title = 'Preview another asset from ' + asset.section;
        el.assetPreview.innerHTML = '';
        decorateAssetThumb(el.assetPreview, asset);
        /* The live crop already contains the asset in place; only fall back to a
           plain image when there is no mounted screen to crop. */
        var liveCrop = el.assetPreview.classList.contains('has-live-crop');
        if (!liveCrop && asset.url && asset.kind === 'image' && !asset.missingFile) {
            var img = document.createElement('img');
            img.src = asset.url;
            img.alt = asset.label + ' preview';
            /* Theme art and wallpapers are 4:3 plates of their own; scale them
               up to the plate instead of leaving a 320px image in a 400px box.
               Tiny icons keep their pixel size rather than turning to mush. */
            var fitLargeImage = function () {
                if (img.naturalWidth >= 160 || img.naturalHeight >= 160) img.classList.add('is-fit-plate');
            };
            if (img.complete) fitLargeImage();
            else img.addEventListener('load', fitLargeImage);
            el.assetPreview.appendChild(img);
        } else if (!liveCrop && asset.kind !== 'font') {
            var icon = document.createElement('i');
            icon.className = 'fa-regular fa-image';
            icon.setAttribute('aria-hidden', 'true');
            el.assetPreview.appendChild(icon);
        }
        var oldStatusControls = el.assetDetail.querySelector('.studio-asset-status-controls');
        if (oldStatusControls) oldStatusControls.remove();
        var statusControls = buildStatusGroupControls(asset, 'detail');
        if (statusControls) {
            statusControls.classList.add('studio-asset-status-controls');
            el.assetDetail.insertBefore(statusControls, el.assetDetail.querySelector('.studio-asset-detail-actions'));
        }
        el.assetReset.disabled = !asset.changed;
        el.assetReplace.disabled = false;
        var blankReplace = asset.placeholder || asset.empty || !String(asset.value || '').trim();
        if (el.assetReplace) {
            el.assetReplace.innerHTML =
                '<i class="fa-solid ' +
                (blankReplace ? 'fa-plus' : 'fa-images') +
                '" aria-hidden="true"></i>' +
                (asset.kind === 'font' ? 'Replace font' : blankReplace ? 'Add image' : 'Replace file');
        }
        el.assetPaste.disabled = asset.kind !== 'image';
        if (el.assetSave) {
            el.assetSave.disabled = false;
            var saveBlank =
                asset.kind === 'image' &&
                (asset.placeholder ||
                    asset.empty ||
                    asset.missingFile ||
                    asset.localMissing ||
                    isPlaceholderValue(asset.value));
            var recSize = saveBlank ? recommendedBlankSize(asset) : null;
            el.assetSave.title = saveBlank
                ? 'Save a blank ' + recSize.width + '×' + recSize.height + ' transparent PNG template for ' + asset.label
                : (saveTarget.saveAssetLabel || 'Save to device') + ' (' + asset.label + ')';
        }
        if (el.assetBlank) {
            el.assetBlank.disabled = asset.kind === 'font';
            el.assetBlank.title =
                asset.kind === 'font'
                    ? 'Fonts cannot be blanked'
                    : 'Bin this file and use a fully transparent placeholder';
        }
        if (el.assetTheme) {
            el.assetTheme.disabled = !state.gallery.length;
            el.assetTheme.title = state.gallery.length
                ? 'Swap in the same asset from another gallery theme'
                : 'The gallery list is unavailable, so there is nothing to swap from';
        }
        var fwNoteEl = el.assetDetail.querySelector('.studio-asset-fw-note');
        if (!fwNoteEl) {
            fwNoteEl = document.createElement('div');
            fwNoteEl.className = 'studio-asset-fw-note';
            fwNoteEl.hidden = true;
            if (el.assetHint && el.assetHint.parentNode === el.assetDetail) {
                el.assetDetail.insertBefore(fwNoteEl, el.assetHint);
            } else {
                el.assetDetail.appendChild(fwNoteEl);
            }
        }
        var detailFwHint = assetFirmwareHint(asset);
        if (detailFwHint) {
            fwNoteEl.innerHTML = '';
            var pill = document.createElement('span');
            pill.className = 'studio-fw-badge is-' + detailFwHint.tone;
            pill.textContent = detailFwHint.badge;
            var msg = document.createElement('span');
            msg.textContent = detailFwHint.note;
            fwNoteEl.appendChild(pill);
            fwNoteEl.appendChild(msg);
            fwNoteEl.hidden = false;
        } else {
            fwNoteEl.hidden = true;
        }
        var sizeHint = asset.kind === 'font' ? 'Fonts keep their source file.' : 'Ideal size: ' + assetSizeLabel(asset) + '.';
        el.assetHint.textContent =
            (asset.localMissing
                ? 'This file is referenced by config.json but is missing from the package. Import a replacement or reset it. '
                : isSystemFallbackSlot(asset.path) && (asset.placeholder || asset.empty)
                  ? 'This slot is empty: the player uses its own default artwork. Add an image to style it. '
                  : asset.placeholder || asset.empty
                    ? 'This slot is blank: config.json points at the shared transparent.png placeholder, so the device keeps the gap instead of drawing its own art. Import an image to fill it. '
                    : '') +
            sizeHint +
            (asset.kind === 'font'
                ? ' Fonts cannot be pasted or blanked, but you can swap in a font from another theme.'
                : ' Drop an image on this row, or copy one and press Ctrl+V / Cmd+V while the row is hovered.') +
            (asset.kind === 'font'
                ? ''
                : isSystemFallbackSlot(asset.path)
                  ? ' Blank clears the line so the player uses its own default.'
                  : ' Blank fills the slot with a transparent placeholder so the device keeps the gap instead of drawing its default icon.');
    }

    function setAssetFilter(filter) {
        if (filter !== 'all' && filter !== 'missing' && filter !== 'changed') filter = 'all';
        state.assetFilter = filter;
        renderAssets();
    }

    function markDirty() {
        state.dirty = true;
        if (el.unsaved) el.unsaved.hidden = false;
        scheduleRecoverySave();
        scheduleWorkspaceSave(300);
    }

    /* Blanking a slot rewrites its config line instead of adding an override, so
       the reset guard counts changed assets, not just override entries. */
    function assetChangeCount() {
        return (state.assets || []).filter(function (asset) {
            return !!asset.changed;
        }).length;
    }

    /* The shared transparent.png override is not a replacement the author made. */
    function realOverrideCount() {
        var keys = Object.keys(state.assetOverrides || {});
        var count = 0;
        for (var i = 0; i < keys.length; i += 1) {
            var entry = state.assetOverrides[keys[i]];
            if (entry && entry.placeholder) continue;
            count += 1;
        }
        return count;
    }

    /* Only artwork counts as a visible change: a new title and author on an
       untouched gallery theme is not a new theme. */
    function imageOverrideCount() {
        return (state.assets || []).filter(function (asset) {
            return asset.kind === 'image' && asset.override && !asset.override.placeholder && !!asset.override.blob;
        }).length;
    }

    function isDirty() {
        return !!(
            state.dirty ||
            state.formDirty ||
            realOverrideCount() > 0
        );
    }

    function confirmReplace(label) {
        if (!state.meta) return true;
        var warning = isDirty()
            ? 'Unsaved replacements and listing edits will be lost.'
            : 'The theme currently in Studio will be closed.';
        return window.confirm('Replace ' + (state.meta.name || 'the current theme') + ' with ' + label + '?\n\n' + warning);
    }

    function openAssetPicker(assetId) {
        var asset = state.assetById[assetId];
        if (!asset) return;
        state.pendingAssetId = assetId;
        el.assetInput.accept = asset.kind === 'font' ? '.ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2' : 'image/*';
        el.assetInput.click();
    }

    async function replaceAssetFromFile(assetId, file) {
        var asset = state.assetById[assetId];
        if (!asset || !file) return;
        if (file.size > 24 * 1024 * 1024) {
            toast('That file is larger than 24 MB. Choose a smaller asset.');
            return;
        }
        var isFont = /\.(ttf|otf|woff2?)$/i.test(file.name || '');
        if (asset.kind === 'font' && !isFont) {
            toast('That slot needs a font file.');
            return;
        }
        if (asset.kind === 'image' && !/^image\//i.test(file.type || '') && !/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(file.name || '')) {
            toast('That slot needs an image.');
            return;
        }
        var working = file;
        if (String(asset.path || '').indexOf('solarConfig.') === 0) ensureSolarPreviewTarget();
        if (asset.kind === 'image' && !/^image\//i.test(working.type || '')) {
            var ext = (fileName(working.name || '').split('.').pop() || 'png').toLowerCase();
            var inferred = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : ext === 'svg' ? 'image/svg+xml' : 'image/png';
            working = new File([working], working.name || 'image.' + ext, { type: inferred });
        }
        var target = asset.kind === 'image' ? assetTargetSize(asset.path) : null;
        var autoAdjusted = false;
        if (target) {
            var before = working;
            working = await resizeImageFile(working, target);
            if (working !== before) {
                autoAdjusted = true;
                toast(
                    (target.fit === 'contain-pad' ? 'Sized & centered ' : 'Sized ') +
                        asset.label +
                        ' to ' +
                        assetSizeLabel(asset) +
                        '.'
                );
            }
        }
        var targetValue = String(asset.value || '').trim();
        if (!targetValue || isPlaceholderValue(targetValue)) {
            /* A filled blank slot gets its own file name: every blank slot shares
               transparent.png, so writing the replacement there would change them all. */
            targetValue = defaultAssetFileName(asset, working);
            if (isPlaceholderValue(targetValue)) {
                targetValue = String(asset.path || 'asset').replace(/[^\w.-]+/g, '_') + (asset.kind === 'font' ? '.ttf' : '.png');
            }
            writePath(state.config || {}, asset.path, targetValue);
        } else if (asset.kind === 'image' && autoAdjusted && /^image\/png$/i.test(working.type || '') && !/\.png$/i.test(targetValue)) {
            /* Auto-padded transparent PNGs must save with a .png filename so the
               player preserves alpha instead of decoding under a .jpg/.webp name. */
            var oldImgKey = localKey('', targetValue);
            if (state.assetOverrides[oldImgKey] && state.assetOverrides[oldImgKey].url) {
                revokeAssetUrl(state.assetOverrides[oldImgKey].url);
            }
            delete state.assetOverrides[oldImgKey];
            targetValue = targetValue.replace(/\.[^.\/]+$/, '') + '.png';
            writePath(state.config || {}, asset.path, targetValue);
        } else if (asset.kind === 'font') {
            var incomingFontExt = /\.(ttf|otf|woff2?)$/i.exec(working.name || '');
            var existingFontExt = /\.(ttf|otf|woff2?)$/i.exec(targetValue);
            if (incomingFontExt && (!existingFontExt || existingFontExt[1].toLowerCase() !== incomingFontExt[1].toLowerCase())) {
                var oldKey = localKey('', targetValue);
                if (state.assetOverrides[oldKey] && state.assetOverrides[oldKey].url) {
                    revokeAssetUrl(state.assetOverrides[oldKey].url);
                }
                delete state.assetOverrides[oldKey];
                targetValue = targetValue.replace(/\.[^.\/]+$/, '') + '.' + incomingFontExt[1].toLowerCase();
                writePath(state.config || {}, asset.path, targetValue);
            }
        }
        delete state.missingAssetPaths[asset.path];
        delete state.missingAssetValues[asset.path];
        var key = localKey('', targetValue);
        var previous = state.assetOverrides[key];
        if (previous && previous.url) revokeAssetUrl(previous.url);
        var url = URL.createObjectURL(working);
        state.assetUrls.push(url);
        state.assetOverrides[key] = {
            blob: working,
            url: url,
            name: working.name || 'clipboard-image.png',
            size: working.size,
            type: working.type
        };
        if (asset.path === 'themeCover') {
            state.meta.cover = url;
            setCover(el.cover, el.coverWrap, url);
            setCover(el.submitCover, el.submitCoverWrap, url);
        }
        markDirty();
        rebuildAssets({ deferThumbRefresh: true });
        renderSolarFlags();
        selectAsset(asset.id, { skipRemount: true });
        remountPreview('Applying ' + fileName(targetValue) + '…', { focusAssetId: asset.id, preserveScreen: true });
        toast('Replaced ' + asset.label + '. Save when you are ready.');
    }

    function revokeAssetUrl(url) {
        try {
            URL.revokeObjectURL(url);
        } catch (e) {}
        state.assetUrls = state.assetUrls.filter(function (item) {
            return item !== url;
        });
    }

    function resetAsset(assetId) {
        var asset = state.assetById[assetId];
        if (!asset) return;
        var key = localKey('', asset.value);
        var override = state.assetOverrides[key];
        if (override && override.url) revokeAssetUrl(override.url);
        delete state.assetOverrides[key];
        var base = readPath(state.configBase || {}, asset.path);
        if (base === undefined) deletePath(state.config || {}, asset.path);
        else writePath(state.config || {}, asset.path, base);
        if (asset.path === 'themeCover') {
            state.meta.cover = state.baseCover;
            setCover(el.cover, el.coverWrap, state.baseCover);
            setCover(el.submitCover, el.submitCoverWrap, state.baseCover);
        }
        if (configUsesPlaceholder(state.config)) ensurePlaceholderAsset();
        markDirty();
        rebuildAssets({ deferThumbRefresh: true });
        selectAsset(asset.id, { skipRemount: true });
        remountPreview('Restoring ' + asset.label + '…', { focusAssetId: asset.id, preserveScreen: true });
    }

    function resetAssetOverrides() {
        if (state.colorPreviewTimer) {
            window.clearTimeout(state.colorPreviewTimer);
            state.colorPreviewTimer = null;
        }
        (state.assetUrls || []).forEach(function (url) {
            try {
                URL.revokeObjectURL(url);
            } catch (e) {}
        });
        state.assetUrls = [];
        state.assetOverrides = Object.create(null);
        state.pendingAssetId = null;
        state.hoverAssetId = null;
        /* A different theme starts from fully collapsed trays again. */
        state.openTrays = Object.create(null);
    }

    function resetAllAssets() {
        if (!state.config) return;
        resetAssetOverrides();
        state.config = cloneJson(state.configBase);
        state.meta.cover = state.baseCover;
        setCover(el.cover, el.coverWrap, state.baseCover);
        setCover(el.submitCover, el.submitCoverWrap, state.baseCover);
        if (configUsesPlaceholder(state.config)) ensurePlaceholderAsset();
        /* Resetting every replacement puts the theme back where it started, so
           the page is clean again unless the listing details were also edited. */
        state.dirty = !!(realOverrideCount() || JSON.stringify(state.config) !== JSON.stringify(state.configBase));
        syncDraftDirty();
        scheduleRecoverySave();
        rebuildAssets({ deferThumbRefresh: true });
        remountPreview('Restoring the original theme…');
        toast('All asset replacements were reset.');
    }

    function remountPreview(label, opts) {
        setLoading(true, label || 'Updating preview…');
        mountPreview(opts).catch(function (err) {
            showPreviewError(err);
        });
    }

    function readClipboardImage() {
        if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
            return Promise.reject(new Error('Clipboard reading is unavailable in this browser.'));
        }
        return navigator.clipboard.read().then(function (items) {
            var item = items.find(function (entry) {
                return entry.types.some(function (type) {
                    return type.indexOf('image/') === 0;
                });
            });
            if (!item) throw new Error('No image is on the clipboard.');
            var type = item.types.find(function (entry) {
                return entry.indexOf('image/') === 0;
            });
            return item.getType(type).then(function (blob) {
                var ext = (type.split('/')[1] || 'png').replace('jpeg', 'jpg');
                return new File([blob], 'clipboard-image.' + ext, { type: type });
            });
        });
    }

    function pasteIntoAsset(assetId) {
        var asset = state.assetById[assetId];
        if (!asset || asset.kind !== 'image') {
            toast('Choose an image asset first.');
            return;
        }
        readClipboardImage()
            .then(function (file) {
                replaceAssetFromFile(asset.id, file);
            })
            .catch(function (err) {
                toast((err && err.message) || 'Could not read the clipboard. Use Ctrl+V / Cmd+V while hovering the row.');
            });
    }

    /* —— Bin (transparent placeholder) —— */

    /* Binning a slot points its config line at the shared transparent.png, so the
       row reads Blank and the package carries one placeholder instead of a
       one-off file per binned asset. */
    function blankAsset(assetId) {
        var asset = state.assetById[assetId];
        if (!asset) return;
        if (asset.kind === 'font') {
            toast('Fonts cannot be blanked. Replace the font file, or reset it to the theme original.');
            return;
        }
        if (String(asset.path || '').indexOf('solarConfig.') === 0) ensureSolarPreviewTarget();
        delete state.missingAssetPaths[asset.path];
        delete state.missingAssetValues[asset.path];
        if (isSystemFallbackSlot(asset.path)) {
            deletePath(state.config, asset.path);
            if (configUsesPlaceholder(state.config)) ensurePlaceholderAsset();
            markDirty();
            rebuildAssets({ deferThumbRefresh: true });
            selectAsset(asset.id, { skipRemount: true });
            remountPreview('Clearing ' + asset.label + '…', { focusAssetId: asset.id, preserveScreen: true });
            toast('Cleared ' + asset.label + ': the player now uses its own default.');
            return;
        }
        writePath(state.config, asset.path, PLACEHOLDER_FILE);
        ensurePlaceholderAsset();
        if (asset.path === 'themeCover') {
            state.meta.cover = '';
            setCover(el.cover, el.coverWrap, '');
            setCover(el.submitCover, el.submitCoverWrap, '');
        }
        markDirty();
        rebuildAssets({ deferThumbRefresh: true });
        renderSolarFlags();
        selectAsset(asset.id, { skipRemount: true });
        remountPreview('Blanking ' + asset.label + '…', { focusAssetId: asset.id, preserveScreen: true });
        toast('Binned ' + asset.label + ': the slot now reads Blank and points at the transparent placeholder.');
    }

    /* —— Swap from another theme —— */

    var THEME_PICKER_PAGE_SIZE = 24;
    var THEME_PICKER_CONCURRENCY = 8;
    var transparentImageCache = Object.create(null);
    var alphaProbeCanvas = null;

    var themePickerState = {
        assetId: '',
        session: 0,
        themes: [],
        cursor: 0,
        shownCount: 0,
        targetCount: THEME_PICKER_PAGE_SIZE,
        inFlight: 0,
        query: '',
        manifest: null
    };

    function isPixelBufferFullyTransparent(data) {
        if (!data || !data.length) return true;
        for (var i = 3; i < data.length; i += 4) {
            if (data[i] !== 0) return false;
        }
        return true;
    }

    /* Fast filename screen for obvious transparent placeholder files; arbitrarily
       named blank PNGs are caught by full-pixel alpha inspection below. */
    function isTransparentPlaceholderFileName(value) {
        var name = fileName(String(value || '')).toLowerCase();
        if (!name) return true;
        if (name === PLACEHOLDER_FILE) return true;
        return /^transparent(?:[_-].*)?\.(png|gif|webp|bmp|svg)$/i.test(name);
    }

    function isImageElementFullyTransparent(img, cacheKey) {
        if (cacheKey && Object.prototype.hasOwnProperty.call(transparentImageCache, cacheKey)) {
            return transparentImageCache[cacheKey];
        }
        var w = img ? img.naturalWidth || img.width || 0 : 0;
        var h = img ? img.naturalHeight || img.height || 0 : 0;
        if (!w || !h) {
            if (cacheKey) transparentImageCache[cacheKey] = true;
            return true;
        }
        if (!alphaProbeCanvas) alphaProbeCanvas = document.createElement('canvas');
        var maxDim = 2048;
        var drawW = w;
        var drawH = h;
        if (drawW > maxDim || drawH > maxDim) {
            var scale = Math.min(maxDim / drawW, maxDim / drawH);
            drawW = Math.max(1, Math.round(drawW * scale));
            drawH = Math.max(1, Math.round(drawH * scale));
        }
        var fullyTransparent = false;
        try {
            alphaProbeCanvas.width = drawW;
            alphaProbeCanvas.height = drawH;
            var ctx = alphaProbeCanvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
                ctx.clearRect(0, 0, drawW, drawH);
                ctx.drawImage(img, 0, 0, drawW, drawH);
                fullyTransparent = isPixelBufferFullyTransparent(ctx.getImageData(0, 0, drawW, drawH).data);
            }
        } catch (err) {
            fullyTransparent = false;
        } finally {
            try {
                alphaProbeCanvas.width = 1;
                alphaProbeCanvas.height = 1;
            } catch (e) {}
        }
        if (cacheKey) transparentImageCache[cacheKey] = fullyTransparent;
        return fullyTransparent;
    }

    function probeThemePickerImage(url) {
        if (!url) return Promise.resolve(false);
        if (Object.prototype.hasOwnProperty.call(transparentImageCache, url)) {
            return Promise.resolve(!transparentImageCache[url]);
        }
        return new Promise(function (resolve) {
            var img = new Image();
            img.decoding = 'async';
            img.onload = function () {
                resolve(!isImageElementFullyTransparent(img, url));
            };
            img.onerror = function () {
                transparentImageCache[url] = true;
                resolve(false);
            };
            img.src = url;
        });
    }

    /* A plain catalogue URL for another theme's file: galleryFileUrl applies this
       theme's overrides, which must not leak into someone else's package. */
    function catalogAssetUrl(folder, relativePath) {
        var text = String(relativePath || '').trim();
        if (!text) return '';
        if (/^(https?:|data:|blob:)/i.test(text)) return text;
        var stack = String(folder || '')
            .replace(/^\.\/+/, '')
            .replace(/\/+$/, '')
            .split('/')
            .filter(Boolean);
        text.replace(/\\/g, '/')
            .replace(/^\.\/+/, '')
            .replace(/^\/+/, '')
            .split('/')
            .forEach(function (segment) {
                if (!segment || segment === '.') return;
                if (segment === '..') {
                    if (stack.length) stack.pop();
                    return;
                }
                stack.push(segment);
            });
        return '../' + stack.map(encodeURIComponent).join('/');
    }

    function themeConfig(folder) {
        if (!state.galleryConfigs[folder]) {
            state.galleryConfigs[folder] = fetch('../' + encodePath(folder) + '/config.json?v=' + Date.now(), { cache: 'no-cache' })
                .then(function (res) {
                    if (!res.ok) return null;
                    return res.json();
                })
                .catch(function () {
                    return null;
                });
        }
        return state.galleryConfigs[folder];
    }

    function themeAllowsAssetReuse(theme) {
        if (!theme) return false;
        if (window.ThemeAuthorPolicy && typeof window.ThemeAuthorPolicy.themeAssetReuseAllowed === 'function') {
            return window.ThemeAuthorPolicy.themeAssetReuseAllowed({ theme: theme });
        }
        return true;
    }

    /* Y1 draws Bluetooth from homePageConfig.bluetooth; Y2 draws the same idea
       from its Settings row and older themes often left that second slot blank
       or transparent. Let either artwork be imported into either slot: the
       target theme still ends up with the right config.json key for its own
       player, but the picker is no longer limited to themes that already use
       the exact same key. */
    function themePickerSourcePaths(asset) {
        var path = String((asset && asset.path) || '');
        var paths = path ? [path] : [];
        var partner = bluetoothCounterpartId(path);
        if (partner && paths.indexOf(partner) === -1) paths.push(partner);
        return paths;
    }

    function themePickerSourceLabel(asset, sourcePath) {
        if (!sourcePath || !asset || sourcePath === asset.path) return '';
        if (sourcePath === 'homePageConfig.bluetooth') return 'Y1 Home Bluetooth';
        if (sourcePath === 'settingConfig.bluetooth') return 'Y2 Settings Bluetooth';
        return sourcePath;
    }

    function inspectThemePickerCandidate(theme, asset, manifest) {
        var folder = theme && theme.folder;
        if (!folder || !asset) return Promise.resolve(null);
        return themeConfig(folder).then(function (config) {
            var paths = themePickerSourcePaths(asset);
            var missingMap = missingMapForFolder(manifest, folder);
            function tryPath(index) {
                if (index >= paths.length) return Promise.resolve(null);
                var sourcePath = paths[index];
                var value = config ? String(readPath(config, sourcePath) || '').trim() : '';
                if (!value) return tryPath(index + 1);
                if (missingMap[value.toLowerCase()]) return tryPath(index + 1);
                var url = catalogAssetUrl(folder, value);
                if (!url) return tryPath(index + 1);
                if (asset.kind === 'font') {
                    return Promise.resolve({
                        theme: theme,
                        value: value,
                        url: url,
                        isFont: true,
                        sourcePath: sourcePath
                    });
                }
                if (isTransparentPlaceholderFileName(value)) return tryPath(index + 1);
                return probeThemePickerImage(url).then(function (hasVisiblePixels) {
                    if (!hasVisiblePixels) return tryPath(index + 1);
                    return {
                        theme: theme,
                        value: value,
                        url: url,
                        isFont: false,
                        sourcePath: sourcePath
                    };
                });
            }
            return tryPath(0);
        });
    }

    function buildThemePickerRow(candidate, asset) {
        var theme = candidate.theme;
        var row = document.createElement('button');
        row.type = 'button';
        row.className = 'studio-theme-row has-asset';
        row.setAttribute('role', 'listitem');
        row.setAttribute('data-theme-folder', theme.folder);
        row.setAttribute('data-theme-value', candidate.value);
        row.setAttribute(
            'aria-label',
            'Use ' + asset.label.toLowerCase() + ' from ' + (theme.name || theme.folder)
        );

        var thumb = document.createElement('span');
        thumb.className = 'studio-theme-row-thumb' + (candidate.isFont ? ' studio-theme-row-thumb--font' : '');
        if (candidate.isFont) {
            thumb.textContent = 'Aa';
            paintFontSample(thumb, candidate.url);
        } else {
            var img = document.createElement('img');
            img.alt = '';
            img.decoding = 'async';
            img.src = candidate.url;
            thumb.appendChild(img);
        }

        var copy = document.createElement('span');
        copy.className = 'studio-theme-row-copy';
        var name = document.createElement('strong');
        name.textContent = theme.name || theme.folder;
        var byline = document.createElement('span');
        byline.textContent = theme.author ? 'by ' + theme.author : theme.folder;
        copy.appendChild(name);
        copy.appendChild(byline);

        var badge = document.createElement('span');
        badge.className = 'studio-theme-row-badge';
        var sourceLabel = themePickerSourceLabel(asset, candidate.sourcePath);
        badge.textContent = sourceLabel || fileName(candidate.value) || 'Included';
        badge.title = (sourceLabel ? sourceLabel + ' · ' : '') + candidate.value;

        row.appendChild(thumb);
        row.appendChild(copy);
        row.appendChild(badge);
        return row;
    }

    function updateThemePickerFooter() {
        if (!el.themePickerList) return;
        var oldStatus = el.themePickerList.querySelector('[data-theme-status]');
        var oldMore = el.themePickerList.querySelector('[data-theme-more]');
        var scanning = themePickerState.inFlight > 0;
        var hasMore = themePickerState.cursor < themePickerState.themes.length;

        if (scanning) {
            if (oldMore) oldMore.remove();
            if (!oldStatus) {
                var status = document.createElement('div');
                status.className = 'studio-theme-picker-status';
                status.setAttribute('data-theme-status', '');
                status.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i><span>Checking gallery themes…</span>';
                el.themePickerList.appendChild(status);
            } else {
                el.themePickerList.appendChild(oldStatus);
            }
            if (el.themePickerEmpty) el.themePickerEmpty.hidden = true;
            return;
        }

        if (oldStatus) oldStatus.remove();
        if (themePickerState.shownCount === 0) {
            if (oldMore) oldMore.remove();
            if (el.themePickerEmpty) {
                                    el.themePickerEmpty.textContent = themePickerState.query
                    ? 'No matching reusable themes have a non-blank asset for this slot.'
                    : 'No reusable themes have a non-blank asset for this slot. Authors can opt a theme out of reuse without leaving the gallery.';
                el.themePickerEmpty.hidden = false;
            }
            return;
        }

        if (el.themePickerEmpty) el.themePickerEmpty.hidden = true;
        if (hasMore) {
            var remaining = themePickerState.themes.length - themePickerState.cursor;
            if (!oldMore) {
                oldMore = document.createElement('button');
                oldMore.type = 'button';
                oldMore.className = 'studio-btn studio-theme-more';
                oldMore.setAttribute('data-theme-more', '');
            }
            oldMore.textContent = 'Show more themes (' + remaining + ' left to check)';
            el.themePickerList.appendChild(oldMore);
        } else if (oldMore) {
            oldMore.remove();
        }
    }

    function pumpThemePicker(session) {
        if (session !== themePickerState.session || !el.themePickerList) return;
        var asset = state.assetById[themePickerState.assetId];
        if (!asset) return;

        while (
            themePickerState.session === session &&
            themePickerState.shownCount < themePickerState.targetCount &&
            themePickerState.cursor < themePickerState.themes.length &&
            themePickerState.inFlight < THEME_PICKER_CONCURRENCY
        ) {
            var theme = themePickerState.themes[themePickerState.cursor];
            themePickerState.cursor += 1;
            themePickerState.inFlight += 1;
            inspectThemePickerCandidate(theme, asset, themePickerState.manifest)
                .then(function (candidate) {
                    if (themePickerState.session !== session) return;
                    themePickerState.inFlight -= 1;
                    if (candidate && el.themePickerList) {
                        var row = buildThemePickerRow(candidate, asset);
                        var footer =
                            el.themePickerList.querySelector('[data-theme-status]') ||
                            el.themePickerList.querySelector('[data-theme-more]');
                        if (footer) el.themePickerList.insertBefore(row, footer);
                        else el.themePickerList.appendChild(row);
                        themePickerState.shownCount += 1;
                    }
                    pumpThemePicker(session);
                })
                .catch(function () {
                    if (themePickerState.session !== session) return;
                    themePickerState.inFlight -= 1;
                    pumpThemePicker(session);
                });
        }
        updateThemePickerFooter();
    }

    function renderThemePickerRows(query) {
        if (!el.themePickerList) return;
        var asset = state.assetById[themePickerState.assetId];
        if (!asset) return;
        var session = ++themePickerState.session;
        var q = String(query || '').trim().toLowerCase();
        var themes = state.gallery.filter(function (theme) {
            if (!theme || !theme.folder) return false;
            if (state.sourceType === 'gallery' && theme.folder === state.folder) return false;
            if (!themeAllowsAssetReuse(theme)) return false;
            if (!q) return true;
            return [theme.name, theme.folder, theme.author].join(' ').toLowerCase().indexOf(q) !== -1;
        });
        themePickerState.themes = themes;
        themePickerState.cursor = 0;
        themePickerState.shownCount = 0;
        themePickerState.targetCount = THEME_PICKER_PAGE_SIZE;
        themePickerState.inFlight = 0;
        themePickerState.query = q;
        el.themePickerList.innerHTML = '';
        if (!themes.length) {
            if (el.themePickerEmpty) {
                el.themePickerEmpty.textContent = 'No theme matches that search.';
                el.themePickerEmpty.hidden = false;
            }
            return;
        }
        if (el.themePickerEmpty) el.themePickerEmpty.hidden = true;
        loadMissingManifest().then(function (manifest) {
            if (themePickerState.session !== session) return;
            themePickerState.manifest = manifest || {};
            pumpThemePicker(session);
        });
    }

    function loadMoreThemePickerRows() {
        if (!themePickerState.assetId || !el.themePickerList) return;
        themePickerState.targetCount += THEME_PICKER_PAGE_SIZE;
        pumpThemePicker(themePickerState.session);
    }

    function openThemePicker(assetId) {
        var asset = state.assetById[assetId];
        if (!asset || !el.themePicker) return;
        if (!state.gallery.length) {
            toast('The gallery list is unavailable right now, so there are no themes to swap from.');
            return;
        }
        themePickerState.assetId = assetId;
        if (el.themePickerTitle) el.themePickerTitle.textContent = asset.label;
        if (el.themePickerText) {
            el.themePickerText.textContent =
                asset.kind === 'font'
                    ? 'Pick ' +
                      asset.label.toLowerCase() +
                      ' from another gallery theme. Themes without a custom font are hidden, and swapping never touches the other theme.'
                    : 'Pick ' +
                      asset.label.toLowerCase() +
                      ' from another gallery theme. Blank and fully transparent placeholder images are hidden automatically, and swapping never touches the other theme.';
        }
        if (el.themePickerQuery) el.themePickerQuery.value = '';
        el.themePicker.hidden = false;
        renderThemePickerRows('');
        if (el.themePickerQuery) el.themePickerQuery.focus();
    }

    function closeThemePicker() {
        themePickerState.session += 1;
        themePickerState.inFlight = 0;
        if (el.themePicker) el.themePicker.hidden = true;
        if (el.themePickerList) el.themePickerList.innerHTML = '';
        themePickerState.assetId = '';
    }

    function swapAssetFromTheme(folder, value) {
        var asset = state.assetById[themePickerState.assetId];
        if (!asset || !folder || !value) return;
        var theme = state.byFolder[folder];
        var label = (theme && theme.name) || folder;
        var url = catalogAssetUrl(folder, value);
        toast('Loading ' + (fileName(value) || asset.label) + ' from ' + label + '…');
        fetch(url)
            .then(function (res) {
                if (!res.ok) throw new Error('that file is missing from the theme (' + res.status + ')');
                return res.blob();
            })
            .then(function (blob) {
                var ext = (fileName(value).split('.').pop() || 'png').toLowerCase();
                var type = blob.type && blob.type !== 'application/octet-stream'
                    ? blob.type
                    : ext === 'ttf'
                      ? 'font/ttf'
                      : ext === 'otf'
                        ? 'font/otf'
                        : ext === 'woff'
                          ? 'font/woff'
                          : ext === 'woff2'
                            ? 'font/woff2'
                            : 'image/png';
                var file = new File([blob], fileName(value) || 'asset.' + ext, { type: type });
                closeThemePicker();
                return replaceAssetFromFile(asset.id, file).then(function () {
                    toast('Swapped ' + asset.label + ' in from ' + label + '.');
                });
            })
            .catch(function (err) {
                toast('Could not load that asset: ' + ((err && err.message) || 'unknown error'));
            });
    }

    function clearHoveredAsset() {
        state.hoverAssetId = null;
        each(el.assetList ? el.assetList.querySelectorAll('.is-hovered') : [], function (row) {
            row.classList.remove('is-hovered');
        });
        clearPreviewAssetLink();
    }

    function setHoveredAsset(row) {
        clearHoveredAsset();
        if (!row) return;
        state.hoverAssetId = row.getAttribute('data-asset-id');
        row.classList.add('is-hovered');
        highlightPreviewAsset(state.hoverAssetId);
    }

    function stopAssetAutoScroll() {
        if (state.assetScrollTimer) {
            window.clearInterval(state.assetScrollTimer);
            state.assetScrollTimer = null;
        }
        state.assetDragY = 0;
    }

    function startAssetAutoScroll(list, y) {
        state.assetDragY = y;
        if (state.assetScrollTimer) return;
        state.assetScrollTimer = window.setInterval(function () {
            var rect = list.getBoundingClientRect();
            var edge = 38;
            if (state.assetDragY < rect.top + edge) list.scrollTop -= 14;
            else if (state.assetDragY > rect.bottom - edge) list.scrollTop += 14;
        }, 16);
    }

    function setupAssetListEvents() {
        if (!el.assetList) return;
        el.assetList.addEventListener('click', function (event) {
            if (event.target.closest('[data-related-close]')) {
                event.preventDefault();
                clearRelatedAssets();
                return;
            }
            var action = event.target.closest('[data-asset-action]');
            var row = event.target.closest('[data-asset-id]');
            if (action && row) {
                event.preventDefault();
                event.stopPropagation();
                runAssetAction(action.getAttribute('data-asset-action'), row.getAttribute('data-asset-id'));
                return;
            }
            if (row) {
                var rowId = row.getAttribute('data-asset-id');
                /* A tray click is a direct choice, so it drops the related block;
                   a click inside that block keeps it open. */
                if (!row.closest('.studio-related') && state.relatedAnchor) {
                    clearRelatedAssets();
                }
                selectAsset(rowId, { reveal: true });
            }
        });
        el.assetList.addEventListener('keydown', function (event) {
            var row = event.target.closest('[data-asset-id]');
            if (!row || event.target.closest('button')) return;
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                var keyId = row.getAttribute('data-asset-id');
                if (!row.closest('.studio-related') && state.relatedAnchor) {
                    clearRelatedAssets();
                }
                selectAsset(keyId, { reveal: true });
            }
        });
        el.assetList.addEventListener('pointerover', function (event) {
            var row = event.target.closest('[data-asset-id]');
            if (row) setHoveredAsset(row);
        });
        el.assetList.addEventListener('pointerleave', clearHoveredAsset);
        el.assetList.addEventListener('focusin', function (event) {
            var row = event.target.closest('[data-asset-id]');
            if (row) setHoveredAsset(row);
        });
        el.assetList.addEventListener('focusout', function (event) {
            if (!event.relatedTarget || !event.relatedTarget.closest || !event.relatedTarget.closest('[data-asset-id]')) {
                clearHoveredAsset();
            }
        });

        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(function (type) {
            el.assetList.addEventListener(type, function (event) {
                if (!hasFilePayload(event)) return;
                event.preventDefault();
                event.stopPropagation();
                hideDrop();
                if (type === 'dragleave') {
                    if (!el.assetList.contains(event.relatedTarget)) stopAssetAutoScroll();
                    return;
                }
                if (type === 'drop') {
                    stopAssetAutoScroll();
                    var row = event.target.closest('[data-asset-id]');
                    var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
                    if (row && file) {
                        setHoveredAsset(row);
                        replaceAssetFromFile(row.getAttribute('data-asset-id'), file);
                    }
                    return;
                }
                var hovered = event.target.closest('[data-asset-id]');
                if (hovered) setHoveredAsset(hovered);
                if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
                startAssetAutoScroll(el.assetList, event.clientY);
            });
        });

        each(document.querySelectorAll('[data-asset-filter]'), function (btn) {
            btn.addEventListener('click', function () {
                setAssetFilter(btn.getAttribute('data-asset-filter'));
            });
        });
        if (el.assetReplace) {
            el.assetReplace.addEventListener('click', function () {
                if (state.selectedAssetId) openAssetPicker(state.selectedAssetId);
            });
        }
        if (el.assetPaste) {
            el.assetPaste.addEventListener('click', function () {
                if (state.selectedAssetId) pasteIntoAsset(state.selectedAssetId);
            });
        }
        if (el.assetTheme) {
            el.assetTheme.addEventListener('click', function () {
                if (state.selectedAssetId) openThemePicker(state.selectedAssetId);
            });
        }
        if (el.assetSave) {
            el.assetSave.addEventListener('click', function () {
                if (state.selectedAssetId) downloadAsset(state.selectedAssetId);
            });
        }
        if (el.assetBlank) {
            el.assetBlank.addEventListener('click', function () {
                if (state.selectedAssetId) blankAsset(state.selectedAssetId);
            });
        }
        if (el.themePickerClose) {
            el.themePickerClose.addEventListener('click', closeThemePicker);
        }
        if (el.themePicker) {
            el.themePicker.addEventListener('click', function (event) {
                if (event.target === el.themePicker) closeThemePicker();
            });
            document.addEventListener('keydown', function (event) {
                if (event.key === 'Escape' && !el.themePicker.hidden) closeThemePicker();
            });
        }
        if (el.themePickerQuery) {
            var pickerFilterTimer = null;
            el.themePickerQuery.addEventListener('input', function () {
                clearTimeout(pickerFilterTimer);
                pickerFilterTimer = setTimeout(function () {
                    renderThemePickerRows(el.themePickerQuery.value);
                }, 160);
            });
        }
        if (el.themePickerList) {
            el.themePickerList.addEventListener('click', function (event) {
                if (event.target.closest('[data-theme-more]')) {
                    loadMoreThemePickerRows();
                    return;
                }
                var row = event.target.closest('[data-theme-folder]');
                if (!row) return;
                var value = row.getAttribute('data-theme-value');
                if (!value) {
                    toast('That theme never used this asset, so there is nothing to take from it.');
                    return;
                }
                swapAssetFromTheme(row.getAttribute('data-theme-folder'), value);
            });
        }
        if (el.maskEditor) {
            el.maskEditor.addEventListener('click', function (event) {
                var button = event.target.closest('[data-mask-action]');
                if (!button) return;
                var id = button.getAttribute('data-mask-id');
                var action = button.getAttribute('data-mask-action');
                if (!state.assetById[id]) return;
                if (action === 'replace') openAssetPicker(id);
                else if (action === 'save') downloadAsset(id);
                else if (action === 'blank') blankAsset(id);
                else if (action === 'theme') openThemePicker(id);
                else {
                    /* Show moves the simulator to the screen the overlay sits on
                       and highlights the art there. The edit pane stays open:
                       that is where the person clicked, and switching tabs
                       throws away the row they were working on. */
                    selectAsset(id);
                    if (!revealAssetContext(id)) {
                        toast('The preview is still loading, so this overlay cannot be shown yet.');
                    }
                }
            });
        }
        if (el.assetReset) {
            el.assetReset.addEventListener('click', function () {
                if (state.selectedAssetId) resetAsset(state.selectedAssetId);
            });
        }
        if (el.browseFont) {
            el.browseFont.addEventListener('click', function () {
                var font = state.assets.find(function (asset) {
                    return asset.kind === 'font';
                });
                if (font) openAssetPicker(font.id);
                else {
                    setAssetFilter('all');
                    toast('This theme does not declare a font file.');
                }
            });
        }
        if (el.resetAssets) {
            el.resetAssets.addEventListener('click', function () {
                if (!assetChangeCount()) {
                    toast('There are no replacements to reset.');
                    return;
                }
                if (window.confirm('Reset every asset replacement in this theme?')) resetAllAssets();
            });
        }
        if (el.assetInput) {
            el.assetInput.addEventListener('change', function () {
                var file = el.assetInput.files && el.assetInput.files[0];
                var id = state.pendingAssetId;
                el.assetInput.value = '';
                state.pendingAssetId = null;
                if (file && id) replaceAssetFromFile(id, file);
            });
        }
        document.addEventListener('paste', function (event) {
            if (state.mode !== 'edit') return;
            var active = document.activeElement;
            if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
            if (active && active.isContentEditable) return;
            var targetId = state.hoverAssetId || state.selectedAssetId;
            if (!targetId) return;
            var asset = state.assetById[targetId];
            if (!asset || asset.kind !== 'image') return;
            var items = event.clipboardData && event.clipboardData.items ? Array.prototype.slice.call(event.clipboardData.items) : [];
            var imageItem = items.find(function (item) {
                return item.kind === 'file' && /^image\//.test(item.type);
            });
            if (!imageItem) return;
            var file = imageItem.getAsFile();
            if (!file) return;
            event.preventDefault();
            replaceAssetFromFile(targetId, file);
        });
        window.addEventListener('dragend', stopAssetAutoScroll);
        window.addEventListener('drop', stopAssetAutoScroll);
    }

    /* —— Listing form —— */

    function normalizeAuthor(value) {
        return String(value || '')
            .trim()
            .toLowerCase()
            .replace(/^u\//, '')
            .replace(/^@/, '')
            .replace(/\s+/g, ' ');
    }

    function normalizeTitle(value) {
        return String(value || '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '');
    }


    function populateAuthorOptions() {
        if (!el.authorOptions) return;
        var seen = Object.create(null);
        var authors = [];
        state.gallery.forEach(function (theme) {
            var author = String(theme.author || '').trim();
            var key = normalizeAuthor(author);
            if (!key || seen[key]) return;
            seen[key] = true;
            authors.push(author);
        });
        authors.sort(function (a, b) {
            return a.localeCompare(b);
        });
        el.authorOptions.innerHTML = '';
        authors.slice(0, 500).forEach(function (author) {
            el.authorOptions.appendChild(new Option(author, author));
        });
    }

    function matchingListing() {
        var author = normalizeAuthor(el.submitAuthor.value);
        var title = normalizeTitle(el.submitTitle.value);
        if (!author || !title) return null;
        return (
            state.gallery.find(function (theme) {
                return normalizeAuthor(theme.author) === author && normalizeTitle(theme.name) === title;
            }) || null
        );
    }

    /* —— Submit identity ——
       A package whose config details are exactly a gallery listing is either
       that listing's author filing an update or someone building on top of it.
       The studio cannot tell which from the files, so Submit asks before it
       decides: an update is packed with the listing's own details and waits as
       a pull request, a new theme goes up under the submitter's details and can
       be merged automatically once the checks pass. */

    function matchingGalleryListing() {
        var meta = state.meta;
        if (!meta) return null;
        /* A variation's config carries that look's own title ("1M Pip-Boy"), so
           the folder the package came from identifies the listing rather than
           the title inside it. Without this, an update made from inside a
           variation looks like a brand-new theme and would be filed as one. */
        if (state.sourceType === 'gallery' && state.folder) {
            var folder = String(state.folder);
            var byFolder = state.gallery.find(function (theme) {
                return String(theme.folder || '') === folder;
            });
            if (byFolder) return byFolder;
        }
        var title = normalizeTitle(meta.name);
        var author = normalizeAuthor(meta.author);
        if (!title) return null;
        return (
            state.gallery.find(function (theme) {
                return normalizeTitle(theme.name) === title && normalizeAuthor(theme.author) === author;
            }) || null
        );
    }

    function resetIdentity(listing) {
        state.identity = { listing: listing || null, answer: '', changeDetails: '' };
        state.ownUpdate = false;
    }

    /* —— Edit intent ——
       A gallery package can be the submitter's own listing or the starting
       point for a new one, and only they know which. Ask on the way into Edit,
       where the answer changes the hints and the rename copy, rather than
       stopping them at the end on Submit. */
    function galleryListingForIntent() {
        if (state.sourceType !== 'gallery' || !state.folder) return null;
        return state.byFolder[state.folder] || matchingGalleryListing();
    }

    function themeIsInnioasisOwned() {
        var listing = galleryListingForIntent();
        return !!(listing && /^innioasis$/i.test(String(listing.author || '').trim()));
    }

    /* The localized Studio pages carry their own translated copy of the main
       markup. Build the small edit-intent controls there too, so every locale
       gets the same question and the same contextual hint without duplicating
       the block in thirty HTML files. */
    function ensureEditIntentElements() {
        if (!document.getElementById('studio-edit-intent')) {
            var pane = document.getElementById('pane-edit');
            if (pane) {
                var note = document.createElement('div');
                note.className = 'studio-edit-intent';
                note.id = 'studio-edit-intent';
                note.setAttribute('role', 'note');
                note.hidden = true;
                note.innerHTML =
                    '<i class="fa-solid fa-compass-drafting" aria-hidden="true"></i>' +
                    '<span id="studio-edit-intent-text"></span>' +
                    '<button class="studio-mini-btn" id="studio-edit-intent-change" type="button">Change</button>';
                var head = pane.querySelector('.studio-pane-head');
                if (head && head.nextSibling) pane.insertBefore(note, head.nextSibling);
                else if (head) pane.appendChild(note);
                else pane.insertBefore(note, pane.firstChild);
            }
        }
        if (!document.getElementById('studio-edit-intent-modal')) {
            var modal = document.createElement('div');
            modal.className = 'studio-modal studio-edit-intent-modal';
            modal.id = 'studio-edit-intent-modal';
            modal.hidden = true;
            modal.innerHTML =
                '<div class="studio-modal-card studio-edit-intent-card" role="dialog" aria-modal="true" aria-labelledby="studio-edit-intent-title">' +
                '  <div class="studio-onboarding-head">' +
                '    <span class="studio-eyebrow"><i class="fa-solid fa-compass-drafting" aria-hidden="true"></i> Before you edit</span>' +
                '    <button class="studio-onboarding-x" id="studio-edit-intent-x" type="button" aria-label="Close the edit setup question"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>' +
                '  </div>' +
                '  <h2 id="studio-edit-intent-title">How are you using <strong id="studio-edit-intent-name" translate="no" data-i18n-skip>this theme</strong>?</h2>' +
                '  <div class="studio-edit-intent-choices">' +
                '    <button class="studio-edit-intent-choice" id="studio-edit-intent-start" type="button"><i class="fa-solid fa-seedling" aria-hidden="true"></i><strong>Create my own theme</strong><span>Make a new theme from this one. Save it to your computer, or add it to the gallery.</span></button>' +
                '    <button class="studio-edit-intent-choice" id="studio-edit-intent-own" type="button"><i class="fa-solid fa-user-pen" aria-hidden="true"></i><strong>Update my theme</strong><span>Make changes to your own theme, title and description. Updates go live after review and approval.</span></button>' +
                '  </div>' +
                '  <div class="studio-edit-intent-foot"><button class="studio-btn" id="studio-edit-intent-cancel" type="button">Back to preview</button></div>' +
                '</div>';
            document.body.appendChild(modal);
        }
    }

    /* Updates and details changes are reviewed by a person, so the pull request
       carries the author's own note about what changed. The field is created
       here (like the edit-intent card) so all localized Studio shells get it
       without a thirty-file markup copy. */
    function ensureChangeSummaryField() {
        if (document.getElementById('studio-change-summary')) return;
        var form = document.getElementById('studio-submit-form');
        if (!form) return;
        var wrap = document.createElement('div');
        wrap.className = 'studio-field studio-change-summary';
        wrap.id = 'studio-change-summary-wrap';
        wrap.hidden = true;
        wrap.innerHTML =
            '<label for="studio-change-summary">What changed? <span class="studio-required">Required for updates</span></label>' +
            '<textarea id="studio-change-summary" rows="3" maxlength="2000" placeholder="e.g. Added the Y2 File Manager icon and refreshed the Bluetooth row. New wallpaper, same layout and colours."></textarea>' +
            '<p class="studio-hint">This note goes into the automated pull request for gallery maintainers. Say what you changed and anything they should check.</p>';
        var notice = document.getElementById('studio-update-notice');
        if (notice && notice.parentNode === form) form.insertBefore(wrap, notice);
        else form.insertBefore(wrap, form.firstChild);
        var reuse = document.createElement('div');
        reuse.className = 'studio-field studio-reuse-assets';
        reuse.id = 'studio-reuse-assets-wrap';
        reuse.innerHTML =
            '<label class="studio-inline-check" style="align-items:flex-start;gap:9px;">' +
            '<input id="studio-reuse-assets" type="checkbox" checked />' +
            '<span><strong>Allow other gallery themes to reuse this theme’s artwork</strong><br />' +
            'Leave this on if other creators may import these icons and backgrounds with “Swap from another theme”. ' +
            'Turning it off keeps your theme listed in the gallery, but hides its assets from other themes’ pickers.' +
            '</span></label>';
        form.insertBefore(reuse, wrap.nextSibling || null);
        el.changeSummaryWrap = wrap;
        el.changeSummary = document.getElementById('studio-change-summary');
        el.reuseAssets = document.getElementById('studio-reuse-assets');
        if (el.changeSummary) {
            el.changeSummary.addEventListener('input', function () {
                state.formDirty = true;
                markDirty();
                updateChecklist();
            });
        }
        if (el.reuseAssets) {
            el.reuseAssets.addEventListener('change', function () {
                state.formDirty = true;
                markDirty();
            });
        }
    }

    function reuseAssetsAllowed() {
        return !el.reuseAssets || el.reuseAssets.checked !== false;
    }

    function closeEditIntentModal(returnToPreview) {
        var modal = document.getElementById('studio-edit-intent-modal');
        if (!modal || modal.hidden) return;
        modal.hidden = true;
        state.editIntentOpen = false;
        if (returnToPreview && (state.mode === 'edit' || state.mode === 'submit')) setMode('preview');
        scheduleWorkspaceSave(80);
    }

    function openEditIntentModal() {
        ensureEditIntentElements();
        var modal = document.getElementById('studio-edit-intent-modal');
        if (!modal || !state.meta) return;
        /* The question covers the editor. Save the exact row and screen even
           if the reader reloads before answering it. Defer one task so a
           preview click finishes selecting its asset first. */
        window.setTimeout(writeWorkspaceNow, 0);
        var listing = galleryListingForIntent();
        var name = document.getElementById('studio-edit-intent-name');
        if (name) name.textContent = '\u201c' + ((listing && listing.name) || state.meta.name || state.folder || 'this theme') + '\u201d';
        var official = themeIsInnioasisOwned();
        var own = document.getElementById('studio-edit-intent-own');
        if (own) {
            /* An official Innioasis listing is never the visitor's to update.
               A local or unlisted package can still be their own new theme. */
            own.hidden = official;
            own.disabled = official;
            var ownCopy = own.querySelector('span');
            if (ownCopy) {
                ownCopy.textContent = listing
                    ? 'Make changes to your own theme, title and description. Updates go live after review and approval.'
                    : 'Publish this as your own theme under the title and author you enter.';
            }
        }
        modal.hidden = false;
        state.editIntentOpen = true;
        window.setTimeout(function () {
            var focus = official || !listing ? document.getElementById('studio-edit-intent-start') : own;
            if (focus) focus.focus({ preventScroll: true });
        }, 40);
    }

    function syncEditIntent() {
        ensureEditIntentElements();
        var note = document.getElementById('studio-edit-intent');
        var text = document.getElementById('studio-edit-intent-text');
        if (!note || !text) return;
        var intent = state.editIntent;
        note.hidden = !intent;
        note.setAttribute('data-intent', intent || 'unset');
        if (intent === 'own') {
            var listing = galleryListingForIntent();
            text.textContent = listing
                ? 'Editing your theme. Submitting updates the existing listing after review and approval.'
                : 'Editing your theme. Publishing creates a new gallery listing.';
        } else if (intent === 'innioasis') {
            text.textContent = 'Official theme. Your changes become a new theme.';
        } else if (intent === 'starting') {
            text.textContent = 'Making your own theme from this one. The original stays as it is.';
        } else if (intent === 'local') {
            text.textContent = 'Local package. Publishing creates a new theme.';
        } else {
            text.textContent = '';
        }
    }

    function chooseEditIntent(kind) {
        if (kind !== 'own' && kind !== 'starting' && kind !== 'innioasis') return;
        if (kind === 'own' && themeIsInnioasisOwned()) kind = 'starting';
        var listing = galleryListingForIntent();
        state.editIntent = kind;
        state.editIntentOpen = false;
        if (kind === 'own') {
            state.identity.answer = 'own';
            state.identity.changeDetails = listing ? 'no' : '';
            state.ownUpdate = !!listing;
            if (listing) applyOwnDetails();
            else clearSubmitFields();
        } else {
            state.identity.answer = 'other';
            state.identity.changeDetails = '';
            state.ownUpdate = false;
            clearSubmitFields();
        }
        closeEditIntentModal(false);
        syncIdentity();
        updateUpdateNotice();
        syncEditIntent();
        markDirty();
        writeWorkspaceNow();
        if (kind === 'starting') toast('Your changes will become a new theme.');
        else if (kind === 'own') toast('Editing your theme. Updates go to review.');
        else toast('Your changes will become a new theme.');
    }

    function maybeAskEditIntent() {
        if (!state.meta || (state.mode !== 'edit' && state.mode !== 'submit')) {
            syncEditIntent();
            return;
        }
        if (state.editIntent) {
            syncEditIntent();
            return;
        }
        if (state.editIntentOpen) return;
        if (themeIsInnioasisOwned()) {
            state.editIntent = 'innioasis';
            state.identity.answer = 'other';
            state.identity.changeDetails = '';
            state.ownUpdate = false;
            clearSubmitFields();
            syncIdentity();
            updateUpdateNotice();
            syncEditIntent();
            return;
        }
        openEditIntentModal();
    }

    function identityDecided() {
        var identity = state.identity;
        if (!identity.listing) return true;
        if (identity.answer === 'other') return true;
        return identity.answer === 'own' && !!identity.changeDetails;
    }

    function submitActionLabel() {
        return state.ownUpdate ? 'Send update' : 'Send my theme';
    }

    /* —— Originality guard ——
       A gallery theme makes an honest starting point, but filing it back with
       nothing but new details is not a submission. The pane says so before the
       send button is pressed, and submitTheme refuses as well. */
    function ensureOriginalityNotice() {
        if (el.originality) return el.originality;
        var form = el.submitForm;
        if (!form) return null;
        var box = document.createElement('div');
        box.className = 'studio-originality';
        box.id = 'studio-originality';
        box.setAttribute('role', 'note');
        box.hidden = true;
        box.innerHTML =
            '<strong><i class="fa-solid fa-lightbulb" aria-hidden="true"></i> You have not made a new theme yet</strong>' +
            '<p>This is still <span data-originality-name>the gallery theme</span> exactly as it ships. Using a gallery theme as a template is welcome: that is how most themes start. To submit it to the gallery, make it yours first.</p>' +
            '<p>A new theme needs its own artwork. Change the icons, wallpaper, masks, backgrounds or font until the result reads as a different theme; a new title or author on the same artwork is not a new theme.</p>';
        if (el.submitBtn && el.submitBtn.parentNode === form) form.insertBefore(box, el.submitBtn);
        else form.appendChild(box);
        el.originality = box;
        return box;
    }

    function syncOriginalityNotice() {
        var box = el.originality || null;
        var relevant = state.sourceType === 'gallery' && !!state.folder && !state.ownUpdate;
        if (!relevant) {
            if (box) box.hidden = true;
            if (el.submitBtn) el.submitBtn.classList.remove('is-blocked');
            return;
        }
        box = ensureOriginalityNotice();
        if (!box) return;
        var count = imageOverrideCount();
        var nameEl = box.querySelector('[data-originality-name]');
        if (nameEl) {
            nameEl.textContent = '\u201c' + ((state.meta && state.meta.name) || state.folder) + '\u201d';
        }
        box.hidden = false;
        box.classList.toggle('is-satisfied', count > 0);
        if (el.submitBtn) el.submitBtn.classList.toggle('is-blocked', count === 0);
    }

    function isOnlyFileManagerChanged() {
        if (!state.assets || !state.assets.length) return false;
        var changed = state.assets.filter(function (asset) {
            return !!asset.changed;
        });
        if (!changed.length) return false;
        return changed.every(function (asset) {
            return asset.path === FILE_MANAGER_ASSET && !asset.placeholder && !asset.empty;
        });
    }

    function existingListingIdentityChanged() {
        if (!state.ownUpdate || !state.identity || !state.identity.listing) return false;
        var listing = state.identity.listing;
        var title = el.submitTitle ? el.submitTitle.value.trim() : '';
        var author = el.submitAuthor ? el.submitAuthor.value.trim() : '';
        if (!title && !author) return false;
        var origTitle = listing.name || listing.folder || '';
        var origAuthor = listing.author || '';
        return (
            (title && normalizeTitle(title) !== normalizeTitle(origTitle)) ||
            (author && normalizeAuthor(author) !== normalizeAuthor(origAuthor))
        );
    }

    function syncIdentityMismatch() {
        if (!el.identityMismatch) return;
        el.identityMismatch.hidden = !existingListingIdentityChanged();
    }

    function syncIdentity() {
        var identity = state.identity;
        var listing = identity.listing;
        var own = identity.answer === 'own';
        var editing = own && identity.changeDetails === 'yes';
        var listed = own && identity.changeDetails === 'no';
        var ownTheme = identity.answer === 'other';
        /* Confirming authorship hands the top of the pane to the listing tools,
           so the question card steps aside for Manage \u2039theme\u203a. */
        if (el.identity) el.identity.hidden = !!state.editIntent || !listing || own;
        if (listing) {
            if (el.identityName) el.identityName.textContent = '\u201c' + (listing.name || listing.folder) + '\u201d';
            if (el.identityAuthor) el.identityAuthor.textContent = listing.author ? ' by ' + listing.author : '';
        }
        if (el.identityOwnStep) el.identityOwnStep.hidden = !listing || identity.answer !== '';
        if (el.identityChangeStep) el.identityChangeStep.hidden = !listing || !own || !!identity.changeDetails;
        if (el.identityResult) el.identityResult.hidden = !listing || !identityDecided();
        var fmOnly = isOnlyFileManagerChanged();
        var resultTitle = '';
        var resultText = '';
        if (listed) {
            resultTitle = fmOnly ? 'Y2 File Manager update' : 'Sending as an update';
            resultText = fmOnly
                ? 'This adds the Y2 File Manager icon to your existing listing.'
                : 'The package goes up as an update to this listing with its own details, and nothing is published until a maintainer has checked the pull request.';
        } else if (editing) {
            resultTitle = fmOnly ? 'Y2 File Manager update (details editable)' : 'Editing this listing';
            resultText = fmOnly
                ? 'Your listing details are pre-filled below. Leave the original title and author unchanged.'
                : 'The fields below hold the listing\u2019s own details, so you can edit them. Sending packs the result as an update, which waits for a maintainer.';
        } else if (ownTheme) {
            resultTitle = 'Sending as your own theme';
            resultText =
                'Give it your own title and author. The original details stay as placeholder text and disappear as you type, and the theme goes up as a new submission.';
        }
        if (el.identityResultTitle) el.identityResultTitle.textContent = resultTitle;
        if (el.identityResultText) el.identityResultText.textContent = resultText;
        if (el.changeSummaryWrap) el.changeSummaryWrap.hidden = !state.ownUpdate;
        /* The details fields only appear once the question has sent the
           submitter down a path that edits them. */
        if (el.submitDetails) el.submitDetails.hidden = state.editIntent ? false : !!listing && !editing && !ownTheme;
        if (el.submitBtn && !state.busy) {
            var label = el.submitBtn.querySelector('span');
            if (label) label.textContent = submitActionLabel();
        }
        syncIdentityMismatch();
        syncOriginalityNotice();
        updateChecklist();
        syncManageVisibility();
    }

    function updateUpdateNotice() {
        if (!el.updateNotice) return;
        var match = matchingListing();
        var sameLoadedGallery = state.sourceType === 'gallery' && state.folder && match && match.folder === state.folder;
        if (!match || sameLoadedGallery) {
            el.updateNotice.hidden = true;
            if (el.editAck) el.editAck.checked = false;
            return;
        }
        el.updateNotice.hidden = false;
        el.updateFolder.textContent = match.folder;
    }

    function syncPolicy() {
        if (!el.policyBanner) return;
        var policy = null;
        if (window.ThemeAuthorPolicy && typeof window.ThemeAuthorPolicy.uploadPolicyForAuthor === 'function') {
            policy = window.ThemeAuthorPolicy.uploadPolicyForAuthor(el.submitAuthor.value);
        }
        state.pendingPolicy = policy;
        if (!policy || !policy.level) {
            el.policyBanner.hidden = true;
            el.policyBanner.textContent = '';
            el.policyBanner.className = 'studio-policy-banner';
            return;
        }
        el.policyBanner.hidden = false;
        el.policyBanner.textContent = policy.message || 'This author cannot submit to the public gallery.';
        el.policyBanner.className = 'studio-policy-banner is-' + policy.level;
    }

    /* —— Package, save and submit —— */

    function collectConfigAssetValues(config) {
        var seen = Object.create(null);
        var values = [];
        function walk(node) {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) {
                node.forEach(walk);
                return;
            }
            Object.keys(node).forEach(function (key) {
                var value = node[key];
                if (typeof value === 'string') {
                    if (!isThemeAssetValue(value)) return;
                    var clean = value.trim();
                    var k = clean.toLowerCase();
                    if (seen[k]) return;
                    seen[k] = true;
                    values.push(clean);
                    return;
                }
                walk(value);
            });
        }
        walk(config);
        return values;
    }

    function blobForAssetValue(value) {
        var key = localKey('', value);
        var override = state.assetOverrides[key];
        if (override && override.blob) return Promise.resolve(override.blob);
        if (state.sourceType === 'local') {
            var local = state.localFileMap[key];
            if (local) return Promise.resolve(local);
            return Promise.reject(new Error('Missing file: ' + value));
        }
        if (state.sourceType === 'gallery') {
            var cacheKey = localKey('', value);
            var cached = state.galleryBlobCache[cacheKey];
            if (cached) return Promise.resolve(cached);
            return fetch(galleryFileUrl(galleryContentFolder(), value), { cache: 'no-store' })
                .then(function (res) {
                    if (!res.ok) throw new Error('Could not read ' + value + ' (' + res.status + ').');
                    return res.blob();
                })
                .then(function (blob) {
                    state.galleryBlobCache[cacheKey] = blob;
                    return blob;
                });
        }
        return Promise.reject(new Error('No theme package is open.'));
    }

    /* Gallery files are read once and kept for the session. Opening Edit (or
       Upload) warms every file the config points at, so a later save and the
       upload package reuse the bytes already in the page instead of fetching
       each image again. Preview keeps loading only what the simulator paints,
       which is why the warm pass reports progress instead of blocking it. */
    var galleryWarmFolder = '';
    var galleryWarmPromise = null;
    var assetWarmHideTimer = null;

    function setAssetWarmProgress(done, total, failed) {
        if (!el.assetWarm) return;
        if (assetWarmHideTimer) {
            window.clearTimeout(assetWarmHideTimer);
            assetWarmHideTimer = null;
        }
        if (!total) {
            el.assetWarm.hidden = true;
            return;
        }
        el.assetWarm.hidden = false;
        var finished = done >= total;
        el.assetWarm.classList.toggle('is-error', finished && failed > 0);
        if (el.assetWarmLabel) {
            el.assetWarmLabel.textContent = finished
                ? failed
                    ? failed + (failed === 1 ? ' file' : ' files') + ' could not be read — Save will try again'
                    : 'Theme files ready'
                : 'Loading theme files…';
        }
        if (el.assetWarmCount) el.assetWarmCount.textContent = done + ' / ' + total;
        var percent = Math.round((done / total) * 100);
        if (el.assetWarmBar) {
            el.assetWarmBar.value = percent;
            el.assetWarmBar.textContent = percent + '%';
        }
        if (finished && !failed) {
            assetWarmHideTimer = window.setTimeout(function () {
                if (el.assetWarm) el.assetWarm.hidden = true;
            }, 2400);
        }
    }

    function warmGalleryAssets() {
        if (state.sourceType !== 'gallery' || !state.folder || !state.config) return Promise.resolve();
        if (galleryWarmFolder === state.folder && galleryWarmPromise) return galleryWarmPromise;
        var folder = state.folder;
        var values = collectConfigAssetValues(state.config);
        galleryWarmFolder = folder;
        if (!values.length) {
            setAssetWarmProgress(0, 0, 0);
            return Promise.resolve();
        }
        var done = 0;
        var failed = 0;
        setAssetWarmProgress(done, values.length, failed);
        var next = 0;
        function lane() {
            if (next >= values.length) return Promise.resolve();
            var value = values[next];
            next += 1;
            return blobForAssetValue(value)
                .catch(function () {
                    failed += 1;
                })
                .then(function () {
                    done += 1;
                    if (galleryWarmFolder === folder) setAssetWarmProgress(done, values.length, failed);
                    return lane();
                });
        }
        var lanes = [];
        var laneCount = Math.min(6, values.length);
        for (var i = 0; i < laneCount; i += 1) lanes.push(lane());
        galleryWarmPromise = Promise.all(lanes).then(function () {
            if (galleryWarmFolder === folder) {
                setAssetWarmProgress(values.length, values.length, failed);
                if (state.mode === 'edit') scheduleThumbRefresh(120);
            }
        });
        return galleryWarmPromise;
    }

    function cleanThemeDescription(raw) {
        var text = String(raw || '').trim();
        if (!text) return '';
        var low = text.toLowerCase();
        var isThemeless = String(state.folder || '').trim().toLowerCase() === 'themeless';
        if (
            /^blank template theme with full config coverage for easy customization\.?/.test(low) ||
            (!isThemeless && /^a blank canvas to start\.\s*drop in your own desktop_wallpaper\.png\b/.test(low)) ||
            /\bis a custom theme for the innioasis y1( and y2)?\.?$/.test(low) ||
            /^download the .+ theme for (the )?innioasis y1\b/.test(low)
        ) {
            return '';
        }
        return text;
    }

    var CLIENT_SUBMITTED_DATES_KEY = 'y1-theme-submitted-dates';

    function clientIsoTimestamp(date) {
        var d = date instanceof Date ? date : new Date();
        var pad = function (n) {
            return String(n).padStart(2, '0');
        };
        var tzMin = -d.getTimezoneOffset();
        var sign = tzMin >= 0 ? '+' : '-';
        var absTz = Math.abs(tzMin);
        return (
            d.getFullYear() +
            '-' +
            pad(d.getMonth() + 1) +
            '-' +
            pad(d.getDate()) +
            'T' +
            pad(d.getHours()) +
            ':' +
            pad(d.getMinutes()) +
            ':' +
            pad(d.getSeconds()) +
            sign +
            pad(Math.floor(absTz / 60)) +
            ':' +
            pad(absTz % 60)
        );
    }

    function readClientSubmissionDates() {
        try {
            var raw = window.localStorage.getItem(CLIENT_SUBMITTED_DATES_KEY);
            var parsed = raw ? JSON.parse(raw) : null;
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch (_) {
            return {};
        }
    }

    function clientSubmissionKeys(folder, title, author) {
        var keys = [];
        var f = String(folder || '').trim().toLowerCase();
        if (f) keys.push('folder:' + f);
        var t = String(title || '').trim().toLowerCase().replace(/\s+/g, ' ');
        var a = String(author || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (t && a) keys.push('ta:' + t + '::' + a);
        return keys;
    }

    function lookupClientSubmissionDate(folder, title, author) {
        var map = readClientSubmissionDates();
        var keys = clientSubmissionKeys(folder, title, author);
        for (var i = 0; i < keys.length; i += 1) {
            var val = typeof map[keys[i]] === 'string' ? map[keys[i]].trim() : '';
            if (val) return val;
        }
        return '';
    }

    function recordClientSubmissionDate(folder, title, author, iso) {
        var stamp = String(iso || '').trim();
        if (!stamp) return;
        try {
            var map = readClientSubmissionDates();
            var keys = clientSubmissionKeys(folder, title, author);
            var changed = false;
            for (var i = 0; i < keys.length; i += 1) {
                if (!map[keys[i]]) {
                    map[keys[i]] = stamp;
                    changed = true;
                }
            }
            if (changed) {
                window.localStorage.setItem(CLIENT_SUBMITTED_DATES_KEY, JSON.stringify(map));
            }
        } catch (_) {}
    }

    function resolveOriginalSubmittedAt(listing, folder, title, author) {
        var cfgDate =
            state.config && state.config.theme_info && typeof state.config.theme_info.submittedAt === 'string'
                ? state.config.theme_info.submittedAt.trim()
                : '';
        if (cfgDate) return cfgDate;
        var listingDate =
            listing && typeof listing.submittedAt === 'string' ? listing.submittedAt.trim() : '';
        if (listingDate) return listingDate;
        var metaDate =
            state.meta && typeof state.meta.submittedAt === 'string' ? state.meta.submittedAt.trim() : '';
        if (metaDate) return metaDate;
        return lookupClientSubmissionDate(folder || (listing && listing.folder) || state.folder, title, author);
    }

    function formatClientTimestampDisplay(value) {
        var raw = String(value || '').trim();
        if (!raw) return '';
        var dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        try {
            if (dateOnly) {
                var localDate = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
                return localDate.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
            }
            var parsed = new Date(raw);
            if (!Number.isNaN(parsed.getTime())) {
                return parsed.toLocaleString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit'
                });
            }
        } catch (_) {}
        return raw;
    }

    /* The original date comes from the listing itself, never from the submitter:
       uploads never asked for it and older PRs did not record it, so guessing at
       it in a form only invents a date the theme did not have. */
    function selectedOriginalSubmittedAt(listing, folder, title, author) {
        return resolveOriginalSubmittedAt(listing, folder, title, author);
    }

    function syncConfigMetadata(config, title, author, submissionMeta) {
        /* Every custom theme leaves with white status bar text (the player
           ignores custom colours), except Y2_Default's factory light privilege. */
        if (!config.statusConfig || typeof config.statusConfig !== 'object' || Array.isArray(config.statusConfig)) {
            config.statusConfig = {};
        }
        if (!isY2DefaultLoaded()) {
            config.statusConfig.statusTextColor = STATUS_TEXT_COLOR;
        }
        if (!config.theme_info || typeof config.theme_info !== 'object' || Array.isArray(config.theme_info)) {
            config.theme_info = {};
        }
        var info = config.theme_info;
        info.title = String(title || '').trim();
        info.author = String(author || '').trim();
        var authorUrl = el.submitAuthorUrl.value.trim();
        var desc = cleanThemeDescription(el.submitDesc.value.trim());
        var external = el.submitExternal.checked ? el.submitExternalUrl.value.trim() : '';
        if (authorUrl) info.authorUrl = authorUrl;
        else delete info.authorUrl;
        if (desc) info.description = desc;
        else delete info.description;
        if (external) info.externalDownloadUrl = external;
        else delete info.externalDownloadUrl;
        /* This is a config.json permission, not a gallery-only preference: the
           exported package and the device both carry the same answer. */
        info.reuseAssets = reuseAssetsAllowed();
        if (submissionMeta && submissionMeta.clientSubmittedAt) {
            if (submissionMeta.isUpdate) {
                var orig = String(submissionMeta.originalSubmittedAt || info.submittedAt || '').trim();
                if (orig) info.submittedAt = orig;
                info.updatedAt = submissionMeta.clientSubmittedAt;
            } else {
                info.submittedAt = submissionMeta.clientSubmittedAt;
                delete info.updatedAt;
            }
        } else if (!state.ownUpdate && state.identity && state.identity.answer === 'other') {
            delete info.submittedAt;
            delete info.updatedAt;
        }
    }

    /* One package, both players. The Y1 3.1.2 launcher's ThemeConfig / ItemConfig /
       HomePageConfig / SettingConfig declare a strict subset of the Y2 3.2.8
       classes (verified against both APKs: Y1 has no showNativeIcon, fontScale,
       itemSelectedBackgroundIs9Patch, homePageConfig.fileManager, or the 17
       Y2-only setting icons), so the union is safe. Keep every Y1 key, and never
       advertise art this package does not ship:\n         * fileManager is Y2's row — drop it when there is no icon so Y2 draws
           its native one instead of an empty gap (Y1 ignores the key entirely).\n         * the 9-patch flag only means something when the background really is a
           compiled .9.png; a stretched 9-patch shows its 1px border on Y1. */
    function normalizeConfigForCrossCompat(config, devicePaths, options) {
        if (!config || typeof config !== 'object') return config;
        dropSystemFallbackPlaceholders(config, { useMissing: false });
        ['itemConfig', 'dialogConfig', 'menuConfig', 'homePageConfig', 'fileConfig', 'settingConfig', 'statusConfig'].forEach(
            function (key) {
                /* A dialog block is only needed when the theme actually styles
                   one; an empty object adds noise to every generated config. */
                if (key === 'dialogConfig' && !Object.prototype.hasOwnProperty.call(config, key)) return;
                if (!config[key] || typeof config[key] !== 'object' || Array.isArray(config[key])) config[key] = {};
            }
        );
        var files = Object.create(null);
        (devicePaths || []).forEach(function (path) {
            var rel = String(path || '')
                .replace(/\\/g, '/')
                .replace(/^\.?\//, '')
                .toLowerCase();
            if (rel) files[rel] = true;
        });
        function shipped(value) {
            var rel = String(value || '')
                .replace(/\\/g, '/')
                .replace(/^\.?\//, '')
                .toLowerCase();
            if (!rel) return false;
            if (/transparent\.png$/.test(rel)) return false;
            return !!files[rel];
        }
        var home = config.homePageConfig;
        if (home.fileManager != null && !shipped(home.fileManager)) delete home.fileManager;
        /* Drop unshipped/blank optional Y2 setting icons so Y2 draws its native
           icons instead of blank 1x1 gaps, and Y1 stays cleanly compatible. */
        var setting = config.settingConfig;
        Y2_OPTIONAL_SETTING_SLOTS.forEach(function (entry) {
            var leaf = entry[0].split('.')[1];
            if (leaf && setting[leaf] != null && !shipped(setting[leaf])) delete setting[leaf];
        });
        var item = config.itemConfig;
        if (item.itemSelectedBackgroundIs9Patch) {
            var selectedBg = String(item.itemSelectedBackground || '');
            if (!/\.9\.png$/i.test(selectedBg) || !shipped(selectedBg)) delete item.itemSelectedBackgroundIs9Patch;
        }
        /* Bluetooth is the one slot both launchers read: Y2 points
           homePageConfig.bluetooth at its Settings row, Y1 draws the same key as
           a Home icon. A theme that wants both looks therefore ships
           settingConfig.bluetooth for Y2 next to homePageConfig.bluetooth for Y1
           (each launcher's Gson ignores the key it does not declare), and the
           packager folds the pair back into the single slot the target reads. */
        var targetModel = String((options && options.targetModel) || '').toLowerCase();
        var settingBt = String(setting.bluetooth || '');
        if (targetModel) {
            var homeBt = String(home.bluetooth || '');
            var y1Icon = homeBt;
            if (y1Icon && !/_(?:y1|y2)\.[a-z0-9]+$/i.test(y1Icon)) {
                var y1Sibling = y1Icon.replace(/(\.[a-z0-9]+)$/i, '_Y1$1');
                if (shipped(y1Sibling)) y1Icon = y1Sibling;
            }
            var y2Icon = settingBt;
            if (y2Icon && !/_(?:y1|y2)\.[a-z0-9]+$/i.test(y2Icon)) {
                var y2Sibling = y2Icon.replace(/(\.[a-z0-9]+)$/i, '_Y2$1');
                if (shipped(y2Sibling)) y2Icon = y2Sibling;
            }
            if (!y2Icon && y1Icon) {
                var fromHome = y1Icon.replace(/_y1(\.[a-z0-9]+)$/i, '$1');
                if (shipped(fromHome)) y2Icon = fromHome;
            }
            if (!y1Icon && y2Icon) {
                var fromSetting = y2Icon.replace(/_y2(\.[a-z0-9]+)$/i, '$1');
                y1Icon = shipped(fromSetting) ? fromSetting : y2Icon;
            }
            var chosen = targetModel === 'y1' ? y1Icon || y2Icon : y2Icon || y1Icon;
            if (chosen) home.bluetooth = chosen;
            /* The device must receive stock JSON: the key that only exists to
               carry the other model's artwork has no reader on either player. */
            delete setting.bluetooth;
        }
        if (targetModel === 'y1') delete item.itemSelectedBackgroundIs9Patch;
        return config;
    }

    /* A .9.png carries 1px black stretch guides. Y2 compiles them into a
       NinePatchDrawable; Y1 has no nine-patch code and would paint both guides
       as part of the selection bar, so a Y1 copy ships the same art cropped. */
    async function stripNinePatchGuides(blob) {
        if (!blob || (blob.type && !/image\/png/i.test(blob.type))) return blob;
        try {
            var bitmap = await createImageBitmap(blob);
            if (!bitmap || bitmap.width <= 2 || bitmap.height <= 2) return blob;
            var canvas = document.createElement('canvas');
            canvas.width = bitmap.width - 2;
            canvas.height = bitmap.height - 2;
            var ctx = canvas.getContext('2d');
            if (!ctx) return blob;
            ctx.drawImage(bitmap, 1, 1, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
            var cropped = await new Promise(function (resolve) {
                canvas.toBlob(resolve, 'image/png');
            });
            return cropped || blob;
        } catch (e) {
            return blob;
        }
    }

    async function collectThemeDeviceFiles(reportProgress, folderOverride, options) {
        if (!state.config) throw new Error('Open a theme first.');
        if (!window.ThemePackaging) throw new Error('The theme packager did not load.');
        var report = typeof reportProgress === 'function' ? reportProgress : null;
        function reportPercent(percent, label) {
            if (report) report(percent, label);
        }
        var title = el.submitTitle.value.trim() || state.meta.name || 'Untitled theme';
        var author = el.submitAuthor.value.trim();
        /* Updates pack into the listing's own folder so the gallery reads them
           as that listing's update; new themes use their own title. */
        var stem = safeStem(folderOverride || title);
        var config = cloneJson(state.config);
        dropSystemFallbackPlaceholders(config);
        syncConfigMetadata(config, title, author, options && options.submissionMeta ? options.submissionMeta : null);
        reportPercent(2, 'Preparing theme…');

        var entries = [];
        var blobs = Object.create(null);
        var seenPaths = Object.create(null);
        var totalAssets = 0;
        var readAssets = 0;
        function reportAsset(path) {
            readAssets += 1;
            if (!report || !totalAssets) return;
            reportPercent(
                4 + (readAssets / totalAssets) * 30,
                'Reading ' + (fileName(path) || 'asset') + ' · ' + readAssets + '/' + totalAssets
            );
        }

        if (state.sourceType === 'local') {
            var configValues = collectConfigAssetValues(config);
            totalAssets = state.localFiles.length + configValues.length;
            state.localFiles.forEach(function (entry) {
                var path = entry.path;
                var key = localKey('', path);
                if (!key || seenPaths[key]) return;
                seenPaths[key] = true;
                var override = state.assetOverrides && state.assetOverrides[key];
                var blob = override && override.blob ? override.blob : entry.blob;
                entries.push({ path: path, download_url: path });
                blobs[key] = blob;
                blobs[path.toLowerCase()] = blob;
                reportAsset(path);
            });
            configValues.forEach(function (value) {
                var key = localKey('', value);
                if (!key || seenPaths[key]) return;
                var override = state.assetOverrides && state.assetOverrides[key];
                if (!override || !override.blob) return;
                seenPaths[key] = true;
                entries.push({ path: value, download_url: value });
                blobs[key] = override.blob;
                blobs[value.toLowerCase()] = override.blob;
                reportAsset(value);
            });
        } else {
            var values = collectConfigAssetValues(config);
            totalAssets = values.length;
            for (var i = 0; i < values.length; i += 1) {
                var value = values[i];
                var valueKey = value.toLowerCase();
                if (seenPaths[valueKey]) continue;
                seenPaths[valueKey] = true;
                var blob = await blobForAssetValue(value);
                entries.push({ path: value, download_url: value });
                blobs[valueKey] = blob;
                reportAsset(value);
            }
        }

        var manifest = window.ThemePackaging.buildPackManifest(entries, '', '', config);
        var outputConfig =
            manifest.mode === 'flat'
                ? window.ThemePackaging.rewriteConfigForDeviceFlatPack(config, '', manifest.logicalToDevice)
                : config;
        var deviceFiles = [];
        var packagedDeviceBlobs = Object.create(null);
        manifest.items.forEach(function (item) {
            if (String(item.devicePath || '').toLowerCase() === 'config.json') return;
            var blob =
                blobs[String(item.logicalPath || '').toLowerCase()] ||
                blobs[String(item.resolved || '').toLowerCase()] ||
                blobs[String(item.download_url || '').toLowerCase()];
            if (!blob) throw new Error('Missing file for ' + item.logicalPath + '.');
            deviceFiles.push({ devicePath: item.devicePath, blob: blob });
            packagedDeviceBlobs[String(item.devicePath || '').replace(/\\/g, '/').replace(/^\.\/+/, '').toLowerCase()] = blob;
        });
        normalizeConfigForCrossCompat(
            outputConfig,
            deviceFiles.map(function (entry) {
                return entry.devicePath;
            }),
            options
        );

        return {
            title: title,
            stem: stem,
            outputConfig: outputConfig,
            deviceFiles: deviceFiles,
            blobs: blobs,
            packagedDeviceBlobs: packagedDeviceBlobs
        };
    }

    /* The ingest replaces a theme folder outright, so an update that carried a
       single variation would delete the rest of the listing. Every variation's
       config and art is therefore read back out of the gallery folder before
       the submission is packed. */
    async function readVariationConfig(variant) {
        var folder = variant ? state.folder + '/Variants/' + variant : state.folder;
        try {
            var response = await fetch(galleryFileUrl(folder, 'config.json'), { cache: 'no-store' });
            if (!response.ok) return null;
            var data = await response.json();
            return data && typeof data === 'object' ? data : null;
        } catch (_err) {
            return null;
        }
    }

    /* ``sourceVariant`` is the folder the art is read from, which is the look a
       draft was sketched over; ``overrides`` are that draft's replaced files.
       Reading bypasses the live replacements, so one look's edits never leak
       into another look in the same package. */
    async function collectVariationPackage(sourceVariant, config, options, overrides) {
        if (!window.ThemePackaging) throw new Error('The theme packager did not load.');
        /* The missing-file map belongs to the look on screen, not to every
           variation travelling in the same update. */
        dropSystemFallbackPlaceholders(config, { useMissing: false });
        var folder = sourceVariant ? state.folder + '/Variants/' + sourceVariant : state.folder;
        var values = collectConfigAssetValues(config);
        var seen = Object.create(null);
        var entries = [];
        var blobs = Object.create(null);
        for (var i = 0; i < values.length; i += 1) {
            var value = values[i];
            var key = String(value || '').toLowerCase();
            if (!key || seen[key]) continue;
            seen[key] = true;
            var replacement = overrides && overrides[key];
            var blob = replacement && replacement.blob ? replacement.blob : null;
            if (!blob) {
                try {
                    var response = await fetch(galleryFileUrl(folder, value, true), { cache: 'force-cache' });
                    if (response.ok) blob = await response.blob();
                } catch (_err) {
                    blob = null;
                }
            }
            if (!blob) continue;
            entries.push({ path: value, download_url: value });
            blobs[key] = blob;
        }
        var manifest = window.ThemePackaging.buildPackManifest(entries, '', '', config);
        var outputConfig =
            manifest.mode === 'flat'
                ? window.ThemePackaging.rewriteConfigForDeviceFlatPack(config, '', manifest.logicalToDevice)
                : config;
        var deviceFiles = [];
        manifest.items.forEach(function (item) {
            if (String(item.devicePath || '').toLowerCase() === 'config.json') return;
            var blob =
                blobs[String(item.logicalPath || '').toLowerCase()] ||
                blobs[String(item.resolved || '').toLowerCase()] ||
                blobs[String(item.download_url || '').toLowerCase()];
            if (!blob) return;
            deviceFiles.push({ devicePath: item.devicePath, blob: blob });
        });
        normalizeConfigForCrossCompat(
            outputConfig,
            deviceFiles.map(function (entry) {
                return entry.devicePath;
            }),
            options
        );
        return { config: outputConfig, deviceFiles: deviceFiles };
    }

    async function buildThemePackage(reportProgress, folderOverride, options) {
        if (!window.JSZip) throw new Error('The ZIP builder did not load.');
        var report = typeof reportProgress === 'function' ? reportProgress : null;
        function reportPercent(percent, label) {
            if (report) report(percent, label);
        }
        var collected = await collectThemeDeviceFiles(reportProgress, folderOverride, options);
        var stem = collected.stem;
        var outputConfig = collected.outputConfig;
        var blobs = collected.blobs;
        var packagedDeviceBlobs = collected.packagedDeviceBlobs;
        if (String((options && options.targetModel) || '').toLowerCase() === 'y1') {
            for (var nineIndex = 0; nineIndex < collected.deviceFiles.length; nineIndex += 1) {
                var nineFile = collected.deviceFiles[nineIndex];
                if (!/\.9\.png$/i.test(String(nineFile.devicePath || ''))) continue;
                nineFile.blob = await stripNinePatchGuides(nineFile.blob);
            }
        }
        /* A saved theme is installed by pointing the player at the folder, so
           its ZIP opens straight onto config.json and the art. The upload path
           keeps the stem folder because the ingest expects a theme package. */
        var prefix = options && options.flat ? '' : stem + '/';
        /* A submission of a named variation has to land in the listing's
           Variants folder, exactly where upload.html used to put it. */
        var variationSegment = String((options && options.variant) || state.variant || '').trim();
        var wholeTheme =
            !(options && options.flat) &&
            !!(options && options.includeAllVariants) &&
            state.sourceType === 'gallery' &&
            !!state.folder;
        reportPercent(35, 'Compressing theme…');
        var zip = new window.JSZip();
        if (wholeTheme) {
            /* Every look travels with the update: the open one carries the
               reader's edits, the others are copied as the gallery has them.
               A variation dropped in this tab is simply left out. */
            var otherVariants = variantNames().filter(function (name) {
                return name.toLowerCase() !== variationSegment.toLowerCase();
            });
            var rootPayload = { config: outputConfig, deviceFiles: collected.deviceFiles };
            if (variationSegment) {
                /* The base look carries its own draft when the reader edited it
                   before moving to a variation. */
                var baseDraft = variantDraftFor('');
                if (baseDraft) {
                    rootPayload = await collectVariationPackage(
                        baseDraft.variantSource || '',
                        cloneJson(baseDraft.config || {}),
                        options,
                        draftOverrideBlobs(baseDraft)
                    );
                } else {
                    var baseConfig = await readVariationConfig('');
                    rootPayload = baseConfig
                        ? await collectVariationPackage('', baseConfig, options)
                        : { config: null, deviceFiles: [] };
                }
            }
            if (rootPayload.config) {
                zip.file(prefix + 'config.json', JSON.stringify(rootPayload.config, null, 2));
                rootPayload.deviceFiles.forEach(function (item) {
                    zip.file(prefix + item.devicePath, item.blob);
                });
            }
            if (variationSegment) {
                /* The listing's details are what an update is filed under, but
                   the variation keeps the title it already has. */
                var activeStored = await readVariationConfig(variationSegment);
                var storedTitle =
                    activeStored && activeStored.theme_info && activeStored.theme_info.title
                        ? String(activeStored.theme_info.title)
                        : '';
                if (storedTitle && outputConfig.theme_info) outputConfig.theme_info.title = storedTitle;
                var activePrefix = prefix + 'Variants/' + variationSegment + '/';
                zip.file(activePrefix + 'config.json', JSON.stringify(outputConfig, null, 2));
                collected.deviceFiles.forEach(function (item) {
                    zip.file(activePrefix + item.devicePath, item.blob);
                });
            }
            for (var packIndex = 0; packIndex < otherVariants.length; packIndex += 1) {
                var packName = otherVariants[packIndex];
                reportPercent(
                    36 + ((packIndex + 1) / (otherVariants.length + 1)) * 24,
                    'Packing variation ' + packName + '…'
                );
                var variantPrefix = prefix + 'Variants/' + packName + '/';
                /* A look drafted in this tab travels with its own config and
                   files, even when its folder does not exist yet. */
                var variantDraft = variantDraftFor(packName);
                if (variantDraft) {
                    var draftPayload = await collectVariationPackage(
                        variantDraft.variantSource || '',
                        cloneJson(variantDraft.config || {}),
                        options,
                        draftOverrideBlobs(variantDraft)
                    );
                    zip.file(variantPrefix + 'config.json', JSON.stringify(draftPayload.config, null, 2));
                    draftPayload.deviceFiles.forEach(function (item) {
                        zip.file(variantPrefix + item.devicePath, item.blob);
                    });
                    continue;
                }
                var variantConfig = await readVariationConfig(packName);
                if (!variantConfig) continue;
                var variantPayload = await collectVariationPackage(packName, variantConfig, options);
                zip.file(variantPrefix + 'config.json', JSON.stringify(variantPayload.config, null, 2));
                variantPayload.deviceFiles.forEach(function (item) {
                    zip.file(variantPrefix + item.devicePath, item.blob);
                });
            }
        } else {
            if (variationSegment) prefix = stem + '/Variants/' + variationSegment + '/';
            zip.file(prefix + 'config.json', JSON.stringify(outputConfig, null, 2));
            collected.deviceFiles.forEach(function (item) {
                zip.file(prefix + item.devicePath, item.blob);
            });
        }
        /* Gallery uploads (never player Save ZIPs) include a browser-rendered
           480x360 Home screen capture so the theme displays accurately right
           away; if rendering fails, the GitHub Action captures it instead. */
        if (
            options &&
            options.includeScreenshotPreview === true &&
            window.Y1ThemePreview &&
            typeof window.Y1ThemePreview.renderHomeScreenshotBlob === 'function'
        ) {
            var tempShotUrls = [];
            var tempUrlByKey = Object.create(null);
            try {
                var resolveShotUrl = function (_folder, relPath) {
                    var norm = String(relPath || '')
                        .trim()
                        .replace(/\\/g, '/')
                        .replace(/^\.\/+/, '')
                        .replace(/^\/+/, '');
                    if (!norm) return '';
                    var key = norm.toLowerCase();
                    if (tempUrlByKey[key]) return tempUrlByKey[key];
                    var matched =
                        packagedDeviceBlobs[key] ||
                        blobs[key] ||
                        packagedDeviceBlobs[norm.split('/').pop().toLowerCase()];
                    if (matched) {
                        var objUrl = URL.createObjectURL(matched);
                        tempUrlByKey[key] = objUrl;
                        tempShotUrls.push(objUrl);
                        return objUrl;
                    }
                    return state.sourceType === 'gallery'
                        ? galleryFileUrl(state.contentFolder || state.folder || '', norm)
                        : localFileUrl(state.contentFolder || '', norm);
                };
                var shotBlob = await window.Y1ThemePreview.renderHomeScreenshotBlob(outputConfig, {
                    catalogFolder: '',
                    variantSegment: '',
                    buildFileUrl: resolveShotUrl,
                    maxBytes: 32000
                });
                if (shotBlob && shotBlob.size > 0) {
                    zip.file(prefix + 'screenshot_preview.jpg', shotBlob);
                }
            } catch (_shotErr) {
                /* Fall back gracefully to GitHub Actions screenshot generation. */
            } finally {
                tempShotUrls.forEach(function (u) {
                    try {
                        URL.revokeObjectURL(u);
                    } catch (e) {}
                });
            }
        }
        var zipBlob = await zip.generateAsync(
            {
                type: 'blob',
                compression: 'DEFLATE',
                compressionOptions: { level: 9 },
                streamFiles: true
            },
            function (metadata) {
                reportPercent(35 + (metadata.percent || 0) * 0.65, 'Compressing theme…');
            }
        );
        reportPercent(100, 'Download ready');
        return new File([zipBlob], stem + '.zip', { type: 'application/zip' });
    }

    async function wrapUploadBatch(file, stem) {
        if (!window.JSZip) throw new Error('The ZIP builder did not load.');
        var innerName = (file.name || 'theme.zip').replace(/[^\w.\-()+[\] ]+/g, '_');
        if (!/\.zip$/i.test(innerName)) innerName += '.zip';
        var outer = new window.JSZip();
        outer.file(innerName, await file.arrayBuffer());
        var blob = await outer.generateAsync({ type: 'blob', compression: 'STORE' });
        return new File([blob], safeStem(stem) + '.zip', { type: 'application/zip' });
    }

    function downloadBlob(file) {
        var url = URL.createObjectURL(file);
        var link = document.createElement('a');
        link.href = url;
        link.download = file.name || 'theme.zip';
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(function () {
            try {
                URL.revokeObjectURL(url);
            } catch (e) {}
        }, 15000);
    }

    function setSaveProgress(percent, label) {
        if (!el.saveProgress) return;
        if (saveProgressTimer) {
            window.clearTimeout(saveProgressTimer);
            saveProgressTimer = null;
        }
        var value = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
        el.saveProgress.hidden = false;
        if (label) el.saveProgressLabel.textContent = label;
        el.saveProgressValue.textContent = value + '%';
        if (el.saveProgressBar) {
            el.saveProgressBar.value = value;
            el.saveProgressBar.textContent = value + '%';
        }
    }

    function hideSaveProgress(delay) {
        if (saveProgressTimer) window.clearTimeout(saveProgressTimer);
        saveProgressTimer = window.setTimeout(function () {
            if (el.saveProgress) el.saveProgress.hidden = true;
            saveProgressTimer = null;
        }, delay || 0);
    }

    function setBusy(on, action) {
        state.busy = !!on;
        if (el.save) {
            el.save.disabled = !!on || !state.meta;
            var saveText = el.save.querySelector('span');
            if (saveText) saveText.textContent = on && action === 'save' ? 'Building ZIP…' : saveTarget.label;
        }
        if (el.tryDevice) {
            el.tryDevice.disabled = !!on || !state.meta;
        }
        if (el.submitBtn) {
            el.submitBtn.disabled = !!on || !state.meta;
            var submitText = el.submitBtn.querySelector('span');
            if (submitText) submitText.textContent = on && action === 'submit' ? 'Sending theme…' : submitActionLabel();
        }
        [el.trySelectFolder, el.tryCopyAgain, el.tryChangeFolder, el.trySaveFallback].forEach(function (btn) {
            if (btn) btn.disabled = !!on;
        });
    }

    /* —— Try on Device (USB Storage Mode) —— */

    function supportsTryOnDevicePicker() {
        return typeof window.showDirectoryPicker === 'function' && window.isSecureContext !== false;
    }

    function currentTryThemeStem() {
        var title = (el.submitTitle && el.submitTitle.value.trim()) || (state.meta && state.meta.name) || 'StudioTheme';
        return safeStem(title);
    }

    function setTryDeviceProgress(percent, label) {
        if (!el.tryDeviceProgress) return;
        var val = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
        el.tryDeviceProgress.hidden = false;
        if (el.tryDeviceProgressLabel && label) el.tryDeviceProgressLabel.textContent = label;
        if (el.tryDeviceProgressValue) el.tryDeviceProgressValue.textContent = val + '%';
        if (el.tryDeviceProgressBar) {
            el.tryDeviceProgressBar.value = val;
            el.tryDeviceProgressBar.textContent = val + '%';
        }
    }

    function setTryDeviceStatus(message, ok) {
        if (!el.tryDeviceStatus) return;
        if (!message) {
            el.tryDeviceStatus.hidden = true;
            el.tryDeviceStatus.textContent = '';
            el.tryDeviceStatus.className = 'studio-try-device-status';
            return;
        }
        el.tryDeviceStatus.hidden = false;
        el.tryDeviceStatus.textContent = message;
        el.tryDeviceStatus.className = 'studio-try-device-status' + (ok ? ' is-ok' : ' is-error');
    }

    function syncTryDeviceModalState() {
        var supported = supportsTryOnDevicePicker();
        var connected = !!(supported && state.tryDeviceHandle);
        var repeated = state.tryOnDeviceCount >= 1;
        if (el.tryDeviceFolderName) {
            el.tryDeviceFolderName.textContent = currentTryThemeStem() + '/';
        }
        if (el.tryDeviceReminder) {
            el.tryDeviceReminder.hidden = !repeated;
        }
        if (el.tryDeviceSteps) {
            el.tryDeviceSteps.hidden = !supported;
        }
        if (el.tryDeviceUnsupported) {
            el.tryDeviceUnsupported.hidden = supported;
        }
        if (el.tryDeviceConnected) {
            el.tryDeviceConnected.hidden = !connected;
        }
        if (el.tryDeviceConnectedName && connected) {
            el.tryDeviceConnectedName.textContent = state.tryDeviceHandle.name || 'Themes';
        }
        if (el.trySelectFolder) {
            el.trySelectFolder.hidden = !supported || connected;
        }
        if (el.tryCopyAgain) {
            el.tryCopyAgain.hidden = !connected;
        }
        if (el.tryChangeFolder) {
            el.tryChangeFolder.hidden = !connected;
        }
        if (el.trySaveFallback) {
            el.trySaveFallback.hidden = supported;
        }
    }

    function openTryOnDeviceModal() {
        if (!state.config) {
            toast('Open a theme first.');
            return;
        }
        if (!el.tryDeviceModal) return;
        if (el.tryDeviceProgress) el.tryDeviceProgress.hidden = true;
        setTryDeviceStatus('', true);
        syncTryDeviceModalState();
        el.tryDeviceModal.hidden = false;
        var focusTarget =
            (el.trySelectFolder && !el.trySelectFolder.hidden && el.trySelectFolder) ||
            (el.tryCopyAgain && !el.tryCopyAgain.hidden && el.tryCopyAgain) ||
            (el.trySaveFallback && !el.trySaveFallback.hidden && el.trySaveFallback) ||
            el.tryDeviceClose;
        if (focusTarget) {
            try {
                focusTarget.focus({ preventScroll: true });
            } catch (e) {}
        }
    }

    function closeTryOnDeviceModal() {
        if (state.busy || !el.tryDeviceModal || el.tryDeviceModal.hidden) return;
        el.tryDeviceModal.hidden = true;
    }

    async function resolvePlayerThemesDir(pickedHandle) {
        if (!pickedHandle) return null;
        var pickedName = String(pickedHandle.name || '').trim().toLowerCase();
        if (pickedName !== 'themes') {
            var candidates = ['Themes', 'themes', 'THEMES'];
            for (var i = 0; i < candidates.length; i += 1) {
                try {
                    var child = await pickedHandle.getDirectoryHandle(candidates[i], { create: false });
                    if (child) return child;
                } catch (_missing) {}
            }
        }
        return pickedHandle;
    }

    async function writeBlobToRelativePath(rootDir, relativePath, blob) {
        var parts = String(relativePath || '')
            .replace(/\\/g, '/')
            .replace(/^\/+/, '')
            .split('/')
            .filter(Boolean);
        if (!parts.length) return;
        var dir = rootDir;
        for (var i = 0; i < parts.length - 1; i += 1) {
            dir = await dir.getDirectoryHandle(parts[i], { create: true });
        }
        var fileHandle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
        var writable = await fileHandle.createWritable();
        try {
            await writable.write(blob);
            await writable.close();
        } catch (err) {
            try {
                await writable.abort();
            } catch (_e) {}
            throw err;
        }
    }

    async function copyThemeToDeviceHandle(baseHandle) {
        if (!baseHandle || state.busy) return;
        if (!state.config) {
            toast('Open a theme first.');
            return;
        }
        setBusy(true, 'try-device');
        setTryDeviceStatus('', true);
        setTryDeviceProgress(2, 'Checking folder permissions…');
        try {
            if (typeof baseHandle.requestPermission === 'function') {
                var perm = await baseHandle.requestPermission({ mode: 'readwrite' });
                if (perm !== 'granted') {
                    throw new Error('Write permission to the Themes folder was not granted.');
                }
            }
            var themesDir = await resolvePlayerThemesDir(baseHandle);
            state.tryDeviceHandle = themesDir;
            syncTryDeviceModalState();

            var collected = await collectThemeDeviceFiles(function (pct, label) {
                setTryDeviceProgress(Math.min(40, pct), label);
            });
            var folderName = collected.stem;
            var themeDir = await themesDir.getDirectoryHandle(folderName, { create: true });
            var totalWrites = collected.deviceFiles.length + 1;
            setTryDeviceProgress(42, 'Writing config.json (1/' + totalWrites + ')…');
            await writeBlobToRelativePath(
                themeDir,
                'config.json',
                new Blob([JSON.stringify(collected.outputConfig, null, 2)], { type: 'application/json' })
            );
            for (var i = 0; i < collected.deviceFiles.length; i += 1) {
                var item = collected.deviceFiles[i];
                var step = i + 2;
                setTryDeviceProgress(
                    42 + (step / totalWrites) * 56,
                    'Copying ' + (fileName(item.devicePath) || 'asset') + ' (' + step + '/' + totalWrites + ')…'
                );
                await writeBlobToRelativePath(themeDir, item.devicePath, item.blob);
            }
            setTryDeviceProgress(100, 'Copied to device');

            state.tryOnDeviceCount += 1;
            try {
                window.sessionStorage.setItem('y1-studio-try-device-count', String(state.tryOnDeviceCount));
            } catch (_e) {}
            syncTryDeviceModalState();

            var baseMsg =
                'Copied "' +
                collected.title +
                '" into ' +
                (themesDir.name || 'Themes') +
                '/' +
                folderName +
                '/. Safely eject USB storage on your computer to test it on your player.';
            if (state.tryOnDeviceCount > 1) {
                baseMsg +=
                    ' Since you have tested more than once in this session, remember to restart your device and select another theme (then switch back) so your updated files load fresh.';
            }
            setTryDeviceStatus(baseMsg, true);
            toast('Copied "' + collected.title + '" to ' + (themesDir.name || 'Themes') + '/' + folderName + '/');
        } catch (err) {
            if (err && err.name === 'AbortError') {
                if (el.tryDeviceProgress) el.tryDeviceProgress.hidden = true;
                return;
            }
            setTryDeviceStatus(
                (err && err.message) || 'Could not copy theme files into that folder. Make sure USB Storage Mode is enabled and try again.',
                false
            );
        } finally {
            setBusy(false);
        }
    }

    async function pickThemesFolderAndTry() {
        if (state.busy) return;
        if (!supportsTryOnDevicePicker()) {
            syncTryDeviceModalState();
            return;
        }
        var handle = null;
        try {
            try {
                handle = await window.showDirectoryPicker({ id: 'y1-themes-folder', mode: 'readwrite' });
            } catch (optErr) {
                if (optErr && optErr.name === 'AbortError') return;
                handle = await window.showDirectoryPicker();
            }
        } catch (err) {
            if (err && err.name === 'AbortError') return;
            setTryDeviceStatus((err && err.message) || 'Could not open the folder chooser.', false);
            return;
        }
        if (handle) {
            await copyThemeToDeviceHandle(handle);
        }
    }

    function setSubmitStatus(message, ok, linkUrl, folderHint) {
        if (!el.submitStatus) return;
        el.submitStatus.innerHTML = '';
        el.submitStatus.className = 'studio-submit-status' + (ok ? ' is-ok' : ' is-error');
        var text = document.createElement('span');
        text.textContent = message;
        el.submitStatus.appendChild(text);
        if (linkUrl) {
            var track = trackingUrlFor(linkUrl, folderHint);
            var link = document.createElement('a');
            link.href = track || linkUrl;
            link.target = '_blank';
            link.rel = 'noopener';
            link.textContent = track ? 'Track this request' : 'View pull request';
            el.submitStatus.appendChild(link);
        }
    }

    /* —— Variations of one listing ——————————————————————————————

       A listing can hold several named looks under ``Variants/<name>/`` (Pip-Boy
       ships seven, Stranger Things several). The catalogue's variantFolders is
       the authoritative list; the open theme's own gallery block is a fallback
       for a package that has not been catalogued yet. */
    /* —— Drafts of looks in this tab ————————————————————————————

       Switching the variation list reloads the package from the gallery, so a
       look that exists only here — a new variation, a rename, a set of replaced
       files — would lose its folder and its art. Each look therefore keeps a
       draft in this tab while the reader moves between them: several can be
       sketched at once, each returns as it was left, and a whole-theme
       submission and the recovery snapshot carry all of them. */

    function variantDraftKey(name) {
        return String(name || '').trim().toLowerCase();
    }

    function variantDraftFor(name) {
        return state.variantDrafts[variantDraftKey(name)] || null;
    }

    function variantDraftRecords() {
        var map = Object.create(null);
        Object.keys(state.variantDrafts).forEach(function (key) {
            var draft = state.variantDrafts[key];
            if (!draft) return;
            map[key] = {
                variantDraft: true,
                name: draft.name || '',
                variantSource: draft.variantSource || '',
                variantIsNew: draft.variantIsNew === true,
                renamedFrom: draft.renamedFrom || '',
                savedAt: draft.savedAt || Date.now(),
                config: cloneJson(draft.config || {}),
                meta: cloneJson(draft.meta || {}),
                overrides: (draft.overrides || []).map(function (item) {
                    return {
                        key: item.key,
                        blob: item.blob,
                        name: item.name || '',
                        size: item.size || (item.blob && item.blob.size) || 0,
                        type: item.type || (item.blob && item.blob.type) || ''
                    };
                }),
                selectedAssetId: draft.selectedAssetId || null,
                assetFilter: draft.assetFilter || 'all',
                openTrays: cloneJson(draft.openTrays || {}),
                compactExpanded: draft.compactExpanded === true,
                dirty: true
            };
        });
        return map;
    }

    /* Replaced files of a draft, keyed by the same normalised path the packager
       looks them up by. */
    function draftOverrideBlobs(draft) {
        var map = Object.create(null);
        (draft && Array.isArray(draft.overrides) ? draft.overrides : []).forEach(function (item) {
            if (!item || !item.key || !item.blob) return;
            map[String(item.key).toLowerCase()] = { blob: item.blob };
        });
        return map;
    }

    function syncDraftDirty() {
        if (Object.keys(state.variantDrafts).length) state.dirty = true;
        if (el.unsaved) el.unsaved.hidden = !(state.dirty || state.formDirty);
    }

    /* The session record names the look on screen and carries every draft, so a
       reload comes back to that look with the others still waiting. */
    function saveVariantSession() {
        if (!Object.keys(state.variantDrafts).length && !lookDiffersFromPackage()) return;
        try {
            saveRecoveryNow();
        } catch (e) {}
    }

    function dropVariantDraft(name) {
        var key = variantDraftKey(name);
        if (key && state.variantDrafts[key]) delete state.variantDrafts[key];
        syncDraftDirty();
    }

    /* Whether the look on screen still differs from the package it came from. */
    function lookDiffersFromPackage() {
        if (state.variantIsNew || state.renamedFrom) return true;
        if (realOverrideCount() > 0) return true;
        if (!state.config || !state.configBase) return false;
        return JSON.stringify(state.config) !== JSON.stringify(state.configBase);
    }

    /* Called before another look is loaded. The base look is only a draft once
       it differs from the package; an untouched variation is simply dropped. */
    function stashVariantDraft() {
        if (state.sourceType !== 'gallery' || !state.folder || !state.config) return;
        var key = variantDraftKey(state.variant);
        var differs = lookDiffersFromPackage();
        if (!key && !differs) {
            delete state.variantDrafts[''];
            syncDraftDirty();
            return;
        }
        if (key && !differs && !state.variantIsNew) {
            delete state.variantDrafts[key];
            syncDraftDirty();
            return;
        }
        var draft = {
            variantDraft: true,
            name: state.variant || '',
            variantSource: state.variantSource || '',
            variantIsNew: !!state.variantIsNew,
            renamedFrom: state.renamedFrom || '',
            savedAt: Date.now(),
            config: cloneJson(state.config),
            meta: {
                name: state.meta.name || '',
                author: state.meta.author || '',
                authorUrl: state.meta.authorUrl || '',
                desc: state.meta.desc || '',
                externalDownloadUrl: state.meta.externalDownloadUrl || ''
            },
            overrides: [],
            selectedAssetId: state.selectedAssetId || null,
            assetFilter: state.assetFilter || 'all',
            openTrays: cloneJson(state.openTrays || {}),
            compactExpanded: state.compactExpanded === true,
            dirty: true
        };
        Object.keys(state.assetOverrides || {}).forEach(function (assetKey) {
            var entry = state.assetOverrides[assetKey];
            if (!entry || entry.placeholder || !entry.blob) return;
            draft.overrides.push({
                key: assetKey,
                blob: entry.blob,
                name: entry.name || '',
                size: entry.size || entry.blob.size || 0,
                type: entry.type || entry.blob.type || ''
            });
        });
        state.variantDrafts[key] = draft;
        syncDraftDirty();
    }

    /* A draft or a recovered session remembers the look it belongs to; the
       package itself is read from that look's own folder. */
    function applyStoredThemeVariant(record) {
        if (!record) return;
        /* A session keeps the look in ``variant``; a draft keeps its own name in
           ``name`` because the look on screen is read from its source folder. */
        var stored =
            typeof record.variant === 'string'
                ? record.variant
                : typeof record.name === 'string'
                  ? record.name
                  : null;
        if (stored === null) return;
        state.variant = stored;
        state.variantSource =
            typeof record.variantSource === 'string' ? record.variantSource : stored;
        state.variantIsNew = record.variantIsNew === true;
        state.renamedFrom = typeof record.renamedFrom === 'string' ? record.renamedFrom : '';
        syncUrl();
    }

    function variantNames() {
        var names = [];
        function renamedAway(low) {
            if (state.renamedFrom && String(state.renamedFrom).toLowerCase() === low) return true;
            return Object.keys(state.variantDrafts).some(function (key) {
                var draft = state.variantDrafts[key];
                return !!draft && !!draft.renamedFrom && String(draft.renamedFrom).toLowerCase() === low;
            });
        }
        function add(name) {
            var clean = String(name || '').trim();
            if (!clean || clean === '.') return;
            var low = clean.toLowerCase();
            if (state.removedVariants.some(function (removed) { return String(removed).toLowerCase() === low; })) return;
            /* A renamed variation travels under its new name only. */
            if (renamedAway(low)) return;
            if (names.some(function (existing) { return existing.toLowerCase() === low; })) return;
            names.push(clean);
        }
        var entry = state.folder ? state.byFolder[state.folder] : null;
        if (entry && Array.isArray(entry.variantFolders)) entry.variantFolders.forEach(add);
        var gallery = state.config && state.config.gallery;
        if (gallery && Array.isArray(gallery.variantFolders)) gallery.variantFolders.forEach(add);
        /* A look drafted here is listed like any other, whether or not the
           gallery has its folder yet. */
        Object.keys(state.variantDrafts).forEach(function (key) {
            var draft = state.variantDrafts[key];
            if (draft && draft.name) add(draft.name);
        });
        if (state.variant && state.variantIsNew) add(state.variant);
        return names;
    }

    var VARIANT_NEW_OPTION = '__new_variation__';

    /* Rebuilding a <select> can make the browser emit a change event of its own,
       which would navigate to a variation nobody picked. Edits to the list are
       made under this flag so those events are ignored. */
    var variantSelectRendering = false;

    function renderVariantControls() {
        var select = document.getElementById('studio-variant-select');
        if (!select) return;
        variantSelectRendering = true;
        window.setTimeout(function () {
            variantSelectRendering = false;
        }, 0);
        var wrap = document.getElementById('studio-variant-control');
        var isGallery = state.sourceType === 'gallery' && !!state.folder;
        if (wrap) wrap.hidden = !isGallery;
        if (!isGallery) {
            select.innerHTML = '';
            return;
        }
        var selected = state.variant || '';
        select.innerHTML = '';
        var baseOption = document.createElement('option');
        baseOption.value = '';
        baseOption.textContent =
            ((state.meta && state.meta.name) || 'Base look') +
            ' — base' +
            (state.variantDrafts[''] || (state.dirty && !selected) ? ' (draft)' : '');
        select.appendChild(baseOption);
        variantNames().forEach(function (name) {
            var option = document.createElement('option');
            option.value = name;
            var active = name === selected;
            var draft = active ? null : variantDraftFor(name);
            var isNew = active ? !!state.variantIsNew : !!(draft && draft.variantIsNew);
            var marker = isNew
                ? active && state.renamedFrom
                    ? ' (renamed)'
                    : ' (new)'
                : draft
                  ? ' (draft)'
                  : active && state.dirty
                    ? ' (draft)'
                    : '';
            option.textContent = name + marker;
            select.appendChild(option);
        });
        /* Starting another look belongs with the list of looks rather than
           beside it. */
        var newOption = document.createElement('option');
        newOption.value = VARIANT_NEW_OPTION;
        newOption.textContent = '\uff0b New variation\u2026';
        select.appendChild(newOption);
        select.value = selected;
        var renameButton = document.getElementById('studio-variant-rename');
        if (renameButton) {
            var renameLabel = renameButton.querySelector('span');
            if (renameLabel) renameLabel.textContent = selected ? 'Rename' : 'Rename theme';
            renameButton.disabled = false;
            renameButton.title = selected
                ? 'Rename “' + selected + '”'
                : 'Rename “' + ((state.meta && state.meta.name) || 'this theme') + '” — the main theme name, not a variation';
        }
        var removeButton = document.getElementById('studio-variant-remove');
        if (removeButton) {
            removeButton.disabled = !selected;
            removeButton.title = selected
                ? 'Remove “' + selected + '” from this theme'
                : 'Choose a variation first';
        }
    }

    function switchVariant(name) {
        var clean = String(name || '').trim();
        if (!state.folder || clean === (state.variant || '')) return;
        /* Switching looks reloads the package from the gallery, so the look on
           screen is put aside first: it is still there when the reader comes
           back, along with every other look drafted in this tab. */
        stashVariantDraft();
        try {
            saveRecoveryNow();
        } catch (e) {}
        var draft = variantDraftFor(clean);
        if (draft) {
            loadGalleryTheme(state.folder, draft, draft.variantSource || '');
            return;
        }
        loadGalleryTheme(state.folder, null, clean);
    }

    /* One dialog names a variation, whether it is a new one or an existing one
       getting another name, and also the main theme when the base look is
       selected; only the copy and the submit label differ. */
    function promptVariationName(mode, current) {
        var renaming = mode === 'rename';
        var renamingTheme = mode === 'theme';
        var eyebrow = document.getElementById('studio-variant-eyebrow');
        var title = document.getElementById('studio-variant-title');
        var lead = document.getElementById('studio-variant-lead');
        var submitLabel = document.getElementById('studio-variant-create-label');
        var submitIcon = document.getElementById('studio-variant-create-icon');
        var fieldLabel = document.querySelector('label.studio-variant-field span');
        if (eyebrow) {
            eyebrow.innerHTML = renamingTheme
                ? '<i class="fa-solid fa-pen" aria-hidden="true"></i> Rename theme'
                : renaming
                  ? '<i class="fa-solid fa-pen" aria-hidden="true"></i> Rename variation'
                  : '<i class="fa-solid fa-layer-group" aria-hidden="true"></i> New variation';
        }
        if (title) {
            title.textContent = renamingTheme
                ? 'Rename “' + current + '”'
                : renaming
                  ? 'Rename “' + current + '”'
                  : 'Name this variation';
        }
        if (lead) {
            var renameContext =
                state.editIntent === 'own'
                    ? ' This is your listing, so the new name is used when you submit the update.'
                    : state.editIntent === 'starting' || state.editIntent === 'innioasis'
                      ? ' This renames the new theme you are building; the original listing keeps its name.'
                      : ' Choose whose theme this is on the Edit tab if you want the submission path to follow the new name.';
            lead.innerHTML = renamingTheme
                ? 'This is the main theme name, not a variation: it becomes the name of the theme you are editing and of any new theme started from it.' + renameContext
                : renaming
                  ? 'The new name replaces the old one in the theme you are editing, so saving or submitting writes it under <code>Variants/&lt;new name&gt;/</code> and drops the old folder. The artwork stays as it is on screen.'
                  : 'A variation is another look for the same listing — Pip-Boy ships seven, Stranger Things several. Your edit starts from the version on screen, and saving or submitting stores it under <code>Variants/&lt;name&gt;/</code>.';
        }
        if (submitLabel) {
            submitLabel.textContent = renamingTheme
                ? 'Rename theme'
                : renaming
                  ? 'Rename variation'
                  : 'Create variation';
        }
        if (submitIcon) submitIcon.className = renamingTheme || renaming ? 'fa-solid fa-pen' : 'fa-solid fa-plus';
        if (fieldLabel) {
            fieldLabel.textContent = renamingTheme ? 'Theme name' : renaming ? 'New name' : 'Variation name';
        }
        return new Promise(function (resolve) {
            var modal = document.getElementById('studio-variant-modal');
            var input = document.getElementById('studio-variant-name');
            if (!modal || !input) {
                resolve('');
                return;
            }
            input.value = renaming || renamingTheme ? current : '';
            input.select();
            function onKey(event) {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    finish('');
                }
                if (event.key === 'Enter' && document.activeElement === input) {
                    event.preventDefault();
                    finish(input.value);
                }
            }
            function finish(value) {
                modal.hidden = true;
                document.removeEventListener('keydown', onKey);
                var create = document.getElementById('studio-variant-create');
                var cancel = document.getElementById('studio-variant-cancel');
                var close = document.getElementById('studio-variant-x');
                [create, cancel, close].forEach(function (button) {
                    if (button) button.onclick = null;
                });
                resolve(String(value || '').trim());
            }
            var createButton = document.getElementById('studio-variant-create');
            var cancelButton = document.getElementById('studio-variant-cancel');
            var closeButton = document.getElementById('studio-variant-x');
            if (createButton) createButton.onclick = function () { finish(input.value); };
            if (cancelButton) cancelButton.onclick = function () { finish(''); };
            if (closeButton) closeButton.onclick = function () { finish(''); };
            document.addEventListener('keydown', onKey);
            modal.hidden = false;
            input.focus();
        });
    }

    function promptNewVariation() {
        return promptVariationName('new', '');
    }

    /* Renaming keeps the artwork on screen and moves which folder it is read
       from and written to: the old folder leaves the package, so an update that
       carries the theme also carries the new name. */
    async function renameVariation() {
        var current = state.variant || '';
        /* With the base look selected there is no variation to rename, so the
           button names the theme itself. */
        if (!current) {
            return renameTheme();
        }
        if (state.sourceType !== 'gallery' || !state.folder) {
            toast('Choose a variation to rename first.');
            return;
        }
        var name = await promptVariationName('rename', current);
        if (!name || name === current) return;
        var low = name.toLowerCase();
        var taken = variantNames().some(function (existing) {
            return existing.toLowerCase() === low && existing.toLowerCase() !== current.toLowerCase();
        });
        if (taken) {
            toast('“' + name + '” already exists. Pick another name.');
            return;
        }
        if (state.dirty) {
            try {
                saveRecoveryNow();
            } catch (e) {}
        }
        /* A draft of this look follows it to the new name. */
        var stashedDraft = variantDraftFor(current);
        if (stashedDraft) delete state.variantDrafts[variantDraftKey(current)];
        if (!state.variantIsNew) {
            /* The variation is still on disk under its old name until the package
               is saved or submitted. */
            state.renamedFrom = current;
            state.variantSource = current;
        }
        state.variant = name;
        state.variantIsNew = true;
        state.dirty = true;
        if (stashedDraft) {
            stashedDraft.name = name;
            state.variantDrafts[variantDraftKey(name)] = stashedDraft;
        }
        if (el.unsaved) el.unsaved.hidden = false;
        renderVariantControls();
        syncUrl();
        toast('Renamed “' + current + '” to “' + name + '”. Save or submit the theme to keep it.');
    }

    /* The base look's Rename names the theme itself: the title in this session,
       the config's ``theme_info.title``, and therefore what a new theme started
       from here is called. The gallery folder never moves, so an author
       updating their own listing keeps its URL and can change the main name
       rather than only a variation's. */
    async function renameTheme() {
        if (state.sourceType !== 'gallery' || !state.folder || !state.meta) {
            toast('Open a theme to rename it.');
            return;
        }
        var current = state.meta.name || state.folder;
        var name = await promptVariationName('theme', current);
        if (!name || name === current) return;
        if (name.length > 60) {
            toast('Keep the theme name under 60 characters.');
            return;
        }
        state.meta.name = name;
        var config = state.config;
        if (config) {
            if (
                !config.theme_info ||
                typeof config.theme_info !== 'object' ||
                Array.isArray(config.theme_info)
            ) {
                config.theme_info = {};
            }
            config.theme_info.title = name;
        }
        state.themeRenamed = true;
        state.dirty = true;
        if (el.unsaved) el.unsaved.hidden = false;
        if (el.submitTitle) {
            if (el.submitTitle.value.trim()) el.submitTitle.value = name;
            setPlaceholder(el.submitTitle, name);
        }
        updateChrome();
        renderVariantControls();
        syncUrl();
        updateChecklist();
        toast('Renamed this theme to “' + name + '”. Save or submit it to keep the new name.');
    }

    async function createVariation() {
        if (!state.folder || state.sourceType !== 'gallery') {
            toast('Open a gallery theme to add a variation.');
            return;
        }
        var name = await promptVariationName('new', '');
        if (!name) return;
        if (name === (state.variant || '')) {
            toast('This theme is already showing that variation.');
            return;
        }
        if (variantNames().some(function (existing) { return existing.toLowerCase() === name.toLowerCase(); })) {
            toast('“' + name + '” already exists. Pick another name.');
            return;
        }
        /* The look this one is sketched over is put aside first, so it comes
           back untouched when the reader switches to it. */
        stashVariantDraft();
        /* Keep reading the look on screen (the base theme or the variation it
           was opened from) until the new variation's own folder exists. A look
           that is itself only a draft has no folder to read, so its own source
           carries over. */
        state.variantSource = state.variantIsNew ? state.variantSource || '' : state.variant || '';
        state.variant = name;
        state.variantIsNew = true;
        state.dirty = true;
        if (el.unsaved) el.unsaved.hidden = false;
        renderVariantControls();
        syncUrl();
        toast('Started variation “' + name + '”. Save it, or submit it with the theme.');
    }

    function promptRemoveVariation(name) {
        return new Promise(function (resolve) {
            var modal = document.getElementById('studio-variant-remove-modal');
            if (!modal) {
                resolve(false);
                return;
            }
            var nameEl = document.getElementById('studio-variant-remove-name');
            if (nameEl) nameEl.textContent = name;
            var confirmButton = document.getElementById('studio-variant-remove-confirm');
            var cancelButton = document.getElementById('studio-variant-remove-cancel');
            var closeButton = document.getElementById('studio-variant-remove-x');
            function onKey(event) {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    finish(false);
                }
            }
            function finish(value) {
                modal.hidden = true;
                document.removeEventListener('keydown', onKey);
                [confirmButton, cancelButton, closeButton].forEach(function (button) {
                    if (button) button.onclick = null;
                });
                resolve(value);
            }
            if (confirmButton) confirmButton.onclick = function () { finish(true); };
            if (cancelButton) cancelButton.onclick = function () { finish(false); };
            if (closeButton) closeButton.onclick = function () { finish(false); };
            document.addEventListener('keydown', onKey);
            modal.hidden = false;
            if (confirmButton) confirmButton.focus();
        });
    }

    async function removeVariation() {
        var name = state.variant || '';
        if (state.sourceType !== 'gallery' || !state.folder || !name) {
            toast('Choose a variation to remove first.');
            return;
        }
        /* A variation that only exists in this tab has nothing to confirm: its
           draft is dropped and the look it was sketched over comes back. */
        var draft = variantDraftFor(name);
        if (state.variantIsNew || (draft && draft.variantIsNew)) {
            var source = state.variantSource || '';
            dropVariantDraft(name);
            var sourceDraft = variantDraftFor(source);
            if (sourceDraft) {
                loadGalleryTheme(state.folder, sourceDraft, sourceDraft.variantSource || '');
            } else {
                loadGalleryTheme(state.folder, null, source);
            }
            toast('Discarded the unsaved variation “' + name + '”.');
            return;
        }
        if (!(await promptRemoveVariation(name))) return;
        dropVariantDraft(name);
        var low = name.toLowerCase();
        if (!state.removedVariants.some(function (removed) { return String(removed).toLowerCase() === low; })) {
            state.removedVariants.push(name);
        }
        toast('“' + name + '” removed from this edit. Save or submit the theme to keep it out.');
        loadGalleryTheme(state.folder, null, '');
    }

    function setupVariantControls() {
        var select = document.getElementById('studio-variant-select');
        if (select) {
            select.addEventListener('change', function () {
                if (variantSelectRendering) return;
                if (select.value === VARIANT_NEW_OPTION) {
                    select.value = state.variant || '';
                    void createVariation();
                    return;
                }
                switchVariant(select.value);
            });
        }
        var renameButton = document.getElementById('studio-variant-rename');
        if (renameButton) {
            renameButton.addEventListener('click', function () {
                void renameVariation();
            });
        }
        var removeButton = document.getElementById('studio-variant-remove');
        if (removeButton) {
            removeButton.addEventListener('click', function () {
                void removeVariation();
            });
        }
        renderVariantControls();
    }

    /* A theme carries two Bluetooth artworks when Y1 draws it on Home and Y2
       shows it in Settings, and behaves the same way when it ships separate
       Models/ folders. Only such a theme needs the reader to say which player
       the copy is for; everything else saves exactly as authored. */
    function exportModelChoice() {
        var config = state.config || {};
        var home = config.homePageConfig && typeof config.homePageConfig === 'object' ? config.homePageConfig : {};
        var setting = config.settingConfig && typeof config.settingConfig === 'object' ? config.settingConfig : {};
        var gallery = config.gallery && typeof config.gallery === 'object' ? config.gallery : {};
        var models = gallery.modelFolders && typeof gallery.modelFolders === 'object' ? gallery.modelFolders : {};
        var labels = gallery.modelLabels && typeof gallery.modelLabels === 'object' ? gallery.modelLabels : {};
        var homeBluetooth = String(home.bluetooth || '');
        var settingBluetooth = String(setting.bluetooth || '');
        var needsChoice =
            (!!settingBluetooth && settingBluetooth !== homeBluetooth) ||
            Object.keys(models).length > 0 ||
            /_y1\.[a-z0-9]+$/i.test(homeBluetooth) ||
            /_y2\.[a-z0-9]+$/i.test(homeBluetooth);
        return {
            needsChoice: needsChoice,
            labels: {
                y1: String(labels.y1 || 'Y1 · Home Bluetooth icon'),
                y2: String(labels.y2 || 'Y2 · Settings Bluetooth icon')
            },
            defaultModel: String(gallery.defaultModel || 'y2').toLowerCase() === 'y1' ? 'y1' : 'y2'
        };
    }

    function promptExportModel(choice) {
        return new Promise(function (resolve) {
            var modal = document.getElementById('studio-model-modal');
            var themeName = document.getElementById('studio-model-theme');
            if (!modal) {
                resolve(choice.defaultModel);
                return;
            }
            if (themeName) {
                themeName.textContent =
                    (el.submitTitle && el.submitTitle.value.trim()) || (state.meta && state.meta.name) || 'this theme';
            }
            var y1Button = document.getElementById('studio-model-y1');
            var y2Button = document.getElementById('studio-model-y2');
            var cancelButton = document.getElementById('studio-model-cancel');
            var closeButton = document.getElementById('studio-model-x');
            function setLabel(button, text) {
                if (!button) return;
                var span = button.querySelector('span');
                if (span) span.textContent = text;
                else button.textContent = text;
            }
            setLabel(y1Button, choice.labels.y1);
            setLabel(y2Button, choice.labels.y2);
            function onKey(event) {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    finish('');
                }
            }
            function finish(value) {
                modal.hidden = true;
                document.removeEventListener('keydown', onKey);
                [y1Button, y2Button, cancelButton, closeButton].forEach(function (button) {
                    if (button) button.onclick = null;
                });
                resolve(value);
            }
            if (y1Button) y1Button.onclick = function () { finish('y1'); };
            if (y2Button) y2Button.onclick = function () { finish('y2'); };
            if (cancelButton) cancelButton.onclick = function () { finish(''); };
            if (closeButton) closeButton.onclick = function () { finish(''); };
            document.addEventListener('keydown', onKey);
            modal.hidden = false;
            if (y2Button) y2Button.focus();
        });
    }

    function saveDestinationMessage(destination, fileName) {
        if (destination === 'android-phone' || destination === 'android-tablet') {
            return 'Downloaded ' + fileName + '. Open Downloads on the device, then copy the theme folder into your player’s Themes folder.';
        }
        if (destination === 'iphone' || destination === 'ipad') {
            return 'Downloaded ' + fileName + '. In Safari open Downloads, tap the ZIP to unpack it, then transfer the folder to your player.';
        }
        if (destination === 'watch' || destination === 'tv' || destination === 'fridge') {
            return 'Downloaded ' + fileName + '. These devices install themes from a folder copied over USB or from the gallery, so move the ZIP from Downloads when you are ready.';
        }
        return 'Saved ' + fileName + '. Copy it to your player’s theme folder to install.';
    }

    async function saveTheme(destination) {
        if (state.busy) return;
        if (!state.config) {
            toast('Open a theme first.');
            return;
        }
        var pickerDestinations = { picker: true, pc: true, mac: true, usb: true };
        var usePicker = pickerDestinations[destination] === true;
        var modelChoice = exportModelChoice();
        var targetModel = '';
        if (modelChoice.needsChoice) {
            targetModel = await promptExportModel(modelChoice);
            if (!targetModel) return;
        }
        var pickedHandle = null;
        if (usePicker) {
            if (typeof window.showSaveFilePicker !== 'function') {
                usePicker = false;
                toast('This browser saves to Downloads. The ZIP will open there.');
            } else {
                var pickTitle =
                    (el.submitTitle && el.submitTitle.value.trim()) ||
                    (state.meta && state.meta.name) ||
                    state.folder ||
                    'theme';
                try {
                    pickedHandle = await window.showSaveFilePicker({
                        suggestedName: safeStem(pickTitle) + '.zip',
                        types: [
                            {
                                description: 'Innioasis theme package',
                                accept: { 'application/zip': ['.zip'] }
                            }
                        ]
                    });
                } catch (pickerErr) {
                    if (pickerErr && pickerErr.name === 'AbortError') return;
                    usePicker = false;
                    toast('The folder picker is unavailable here. Saving to Downloads instead.');
                }
            }
        }
        setBusy(true, 'save');
        setSaveProgress(0, 'Preparing theme…');
        try {
            var file = await buildThemePackage(setSaveProgress, null, { flat: true, targetModel: targetModel });
            if (targetModel) {
                /* Two copies of one theme: the name says which player it fits
                   so both can sit in the same folder. */
                var modelLabel = targetModel === 'y1' ? 'Y1' : 'Y2';
                file = new File([file], file.name.replace(/\.zip$/i, '') + ' (' + modelLabel + ').zip', {
                    type: 'application/zip'
                });
            }
            if (state.variant) {
                file = new File([file], file.name.replace(/\.zip$/i, '') + ' (' + state.variant + ').zip', {
                    type: 'application/zip'
                });
            }
            if (pickedHandle) {
                var writable = await pickedHandle.createWritable();
                await writable.write(file);
                await writable.close();
            } else {
                downloadBlob(file);
            }
            if (
                state.sourceType === 'gallery' &&
                state.folder &&
                window.ThemeAnalytics &&
                typeof window.ThemeAnalytics.trackZipDownload === 'function'
            ) {
                window.ThemeAnalytics.trackZipDownload(state.folder, 'studio');
            }
            setSaveProgress(100, pickedHandle ? 'Saved to folder' : 'Download started');
            hideSaveProgress(2400);
            state.dirty = false;
            state.formDirty = false;
            if (el.unsaved) el.unsaved.hidden = true;
            /* The work is in the downloaded ZIP now; there is nothing left to
               recover, and a return visit should start clean. */
            clearRecovery();
            hideRecoveryBanner();
            var savedTitle = el.submitTitle.value.trim() || (state.meta && state.meta.name) || '';
            toast(
                pickedHandle
                    ? 'Saved ' + file.name + ' to the folder you chose.'
                    : saveDestinationMessage(destination, file.name)
            );
            announceSupportNote('save', {
                themeName: savedTitle,
                fileName: file.name,
                delayMs: 350
            });
        } catch (err) {
            hideSaveProgress(0);
            toast((err && err.message) || 'Could not build that theme ZIP.');
        } finally {
            setBusy(false);
        }
    }

    async function submitTheme() {
        if (state.busy) return;
        if (galleryIndexReady) {
            try {
                await galleryIndexReady;
            } catch (_) {
                /* No catalog means no listing can match; the Worker validates
                   the submission either way. */
            }
        }
        /* The catalog can land after the package opened, so the identity
           question may not have been asked yet. Ask it now rather than send an
           update as a new theme. */
        if (!state.identity.listing) {
            var lateListing = matchingGalleryListing();
            if (lateListing) {
                /* A catalog that arrived after the package opened can turn a
                   plain file into a listing update. Ask again, because the
                   earlier answer was made without knowing that. */
                state.editIntent = '';
                syncEditIntent();
                resetIdentity(lateListing);
                syncIdentity();
                updateUpdateNotice();
                updateChecklist();
                maybeAskEditIntent();
                toast(
                    'This package matches the gallery listing \u201c' +
                        (lateListing.name || lateListing.folder) +
                        '\u201d. Choose whose theme it is before sending.'
                );
                return;
            }
        }
        if (!state.config || !state.previewOk) {
            toast('Wait for the theme preview to render first.');
            return;
        }
        if (!identityDecided()) {
            /* The package matches a gallery listing and the question in the
               panel has not been answered: both the intent and the details
               depend on that answer, so nothing is packed up yet. */
            toast(
                state.identity.answer
                    ? 'Say whether the listing details should change before sending.'
                    : 'Answer the question above before sending this theme.'
            );
            if (el.identity) el.identity.scrollIntoView({ block: 'nearest' });
            return;
        }
        var title = el.submitTitle.value.trim();
        var author = el.submitAuthor.value.trim();
        if (!title || !author) {
            toast('Enter your own title and author — the suggested text in the fields does not count.');
            if (!title) el.submitTitle.focus();
            else el.submitAuthor.focus();
            return;
        }
        var changeSummary = state.ownUpdate && el.changeSummary ? el.changeSummary.value.trim() : '';
        if (state.ownUpdate && !changeSummary) {
            if (el.changeSummaryWrap) el.changeSummaryWrap.hidden = false;
            toast('Describe what changed before sending this update.');
            if (el.changeSummary) {
                el.changeSummary.focus();
                el.changeSummary.scrollIntoView({ block: 'nearest' });
            }
            return;
        }
        if (state.ownUpdate && existingListingIdentityChanged()) {
            syncIdentityMismatch();
            if (el.identityMismatch) el.identityMismatch.scrollIntoView({ block: 'nearest' });
            setSubmitStatus(
                'Changing the author or title of an existing gallery theme requires manual verification. Submit it as your own new theme instead, or contact us on Discord or itsryanspecter@gmail.com.',
                false
            );
            toast('To change author or title, submit as a new theme or contact Discord / itsryanspecter@gmail.com.');
            return;
        }
        if (!state.ownUpdate) {
            /* Someone typing a title and author that already belong to a listing is
               about to file an update, not a new theme. Make them say so on purpose. */
            var clash = matchingListing();
            if (clash) {
                var clashIsLoaded = state.sourceType === 'gallery' && state.folder && clash.folder === state.folder;
                if (clashIsLoaded) {
                    toast('Those are the open theme\u2019s details. Use your own title and author to send it as a new theme.');
                } else {
                    toast(
                        '\u201c' +
                            (clash.name || title) +
                            '\u201d is already listed for ' +
                            (clash.author || 'another author') +
                            '. Use your own title and author, or open that theme to update it.'
                    );
                }
                return;
            }
            /* A gallery theme with no replaced artwork is a copy, whatever the
               title says. Only an image counts: colours and details alone are
               not a new theme. */
            if (state.sourceType === 'gallery' && state.folder && imageOverrideCount() === 0) {
                var notice = ensureOriginalityNotice();
                syncOriginalityNotice();
                if (notice) {
                    notice.hidden = false;
                    notice.scrollIntoView({ block: 'nearest' });
                }
                setSubmitStatus(
                    'This is still the gallery theme’s artwork. Make the theme your own before sending it to the gallery.',
                    false
                );
                toast('Make this theme your own before sending it as new.');
                return;
            }
        }
        syncPolicy();
        if (state.pendingPolicy && state.pendingPolicy.level === 'block') {
            setSubmitStatus(state.pendingPolicy.message, false);
            toast('This author cannot submit to the public gallery.');
            return;
        }
        var missing = state.assets.filter(function (asset) {
            return asset.localMissing;
        });
        if (missing.length) {
            setAssetFilter('missing');
            setMode('edit');
            toast('Replace the missing files before submitting.');
            return;
        }
        if (el.submitExternal.checked) {
            var external = el.submitExternalUrl.value.trim();
            if (!/^https?:\/\//i.test(external)) {
                toast('Add a full http(s) link for the external download.');
                el.submitExternalUrl.focus();
                return;
            }
        }
        if (!el.updateNotice.hidden && el.editAck && !el.editAck.checked) {
            toast('Confirm that this is an update to the existing listing.');
            el.editAck.focus();
            return;
        }

        setBusy(true, 'submit');
        setSubmitStatus('Building your package…', true);
        try {
            var stem = safeStem(title);
            var listing = state.identity.listing;
            var updateFolder = state.ownUpdate && listing && listing.folder ? safeStem(listing.folder) : '';
            var packFolder = updateFolder || stem;
            var clientSubmittedAt = clientIsoTimestamp(new Date());
            var originalSubmittedAt = state.ownUpdate
                ? selectedOriginalSubmittedAt(listing, packFolder, title, author)
                : '';
            var file = await buildThemePackage(undefined, packFolder, {
                includeScreenshotPreview: true,
                includeAllVariants: true,
                submissionMeta: {
                    isUpdate: !!state.ownUpdate,
                    clientSubmittedAt: clientSubmittedAt,
                    originalSubmittedAt: originalSubmittedAt
                }
            });
            var batch = await wrapUploadBatch(file, packFolder);
            setSubmitStatus('Sending your theme for review…', true);
            var form = new FormData();
            form.set('zip', batch, batch.name);
            form.set('themeTitle', title);
            form.set('themeAuthor', author);
            form.set('submissionIntent', state.ownUpdate ? 'update' : 'new');
            if (state.ownUpdate) form.set('changeSummary', changeSummary);
            form.set('reuseAssets', reuseAssetsAllowed() ? '1' : '0');
            form.set('clientSubmittedAt', clientSubmittedAt);
            if (state.ownUpdate && originalSubmittedAt) {
                form.set('originalSubmittedAt', originalSubmittedAt);
            }
            if (updateFolder) form.set('targetFolder', updateFolder);
            form.set('shareFolderHints', JSON.stringify([packFolder]));
            var response = await uploadRequest('/api/upload-theme', { method: 'POST', body: form });
            var payload = await response.json().catch(function () {
                return {};
            });
            if (!response.ok) throw new Error(uploadFailureMessage(response.status, payload));
            if (!state.ownUpdate) {
                recordClientSubmissionDate(packFolder, title, author, clientSubmittedAt);
                if (state.config) {
                    if (!state.config.theme_info || typeof state.config.theme_info !== 'object') {
                        state.config.theme_info = {};
                    }
                    state.config.theme_info.submittedAt = clientSubmittedAt;
                }
            } else if (originalSubmittedAt) {
                recordClientSubmissionDate(packFolder, title, author, originalSubmittedAt);
            }
            var prUrl = payload.prUrl ? String(payload.prUrl) : '';
            /* New themes (including ones derived from a listed theme) merge by
               themselves once the checks pass; updates wait for a maintainer.
               Either way the request is tracked on our own page, and the
               submitter is the only one holding that link. */
            setSubmitStatus(
                (state.ownUpdate
                    ? 'Received. Your update is in a pull request.'
                    : 'Received. Your theme is in a pull request.') +
                    (prUrl ? ' Keep this tracking link: it is how you check on the request later.' : ''),
                true,
                prUrl,
                packFolder
            );
            state.dirty = false;
            state.formDirty = false;
            if (el.unsaved) el.unsaved.hidden = true;
            toast('Theme submitted for review.');
            var submitTrack = trackingUrlFor(prUrl, packFolder);
            announceSupportNote(state.ownUpdate ? 'update' : 'submission', {
                themeName: title,
                linkUrl: submitTrack || prUrl,
                linkLabel: submitTrack ? 'Track this request' : 'View pull request'
            });
        } catch (err) {
            var message = (err && err.message) || 'The upload did not complete.';
            setSubmitStatus(message, false);
            toast(message);
        } finally {
            setBusy(false);
        }
    }

    /* —— PWA plumbing: installation stays in the browser's own UI —— */

    function setupPwa() {
        if ('serviceWorker' in navigator && location.protocol !== 'file:') {
            window.addEventListener('load', function () {
                var manifest = document.querySelector('link[rel="manifest"]');
                var swUrl = manifest ? new URL('sw.js', manifest.href).toString() : '/studio-test/sw.js';
                var swScope = manifest ? new URL('./', manifest.href).pathname : '/studio-test/';
                /* A version in the worker URL is what carries a corrected worker
                   past an edge-cached copy of sw.js on the previous release. */
                var swVersion = '63';
                navigator.serviceWorker.register(swUrl + '?v=' + swVersion, { scope: swScope, updateViaCache: 'none' }).catch(function (err) {
                    console.warn('Studio: service worker unavailable', err);
                });
            });
        }
        function paintThemeColor() {
            var meta = document.querySelector('meta[name="theme-color"]');
            if (!meta) return;
            var accent = getComputedStyle(document.documentElement).getPropertyValue('--site-accent').trim();
            if (accent) meta.setAttribute('content', accent);
        }
        paintThemeColor();
        document.addEventListener('innioasis-accent-change', paintThemeColor);
    }

    /* —— Submit details: suggestions stay in placeholders —— */

    function setPlaceholder(field, value) {
        if (!field) return;
        var text = String(value || '').trim();
        if (!text) return;
        field.placeholder = text;
        field.title = 'From the open theme: ' + text;
    }

    function clearSubmitFields() {
        [el.submitTitle, el.submitAuthor, el.submitDesc, el.submitAuthorUrl, el.submitExternalUrl].forEach(function (field) {
            if (field) field.value = '';
        });
        if (el.submitExternal) el.submitExternal.checked = false;
        if (el.submitExternalWrap) el.submitExternalWrap.hidden = true;
    }

    function applyOwnDetails() {
        if (!state.meta) return;
        var meta = state.meta;
        var listing = state.identity && state.identity.listing;
        /* An update keeps the listing's own name, so a variation's title cannot
           rename the theme it belongs to — unless the submitter renamed the
           main theme on purpose, which is exactly what should be sent. */
        if (el.submitTitle) {
            el.submitTitle.value = state.themeRenamed
                ? meta.name || ''
                : (listing && listing.name) || meta.name || '';
        }
        if (el.submitAuthor) el.submitAuthor.value = meta.author || '';
        if (el.submitDesc) el.submitDesc.value = cleanThemeDescription(meta.desc || '');
        if (el.submitAuthorUrl) el.submitAuthorUrl.value = meta.authorUrl || '';
        if (meta.externalDownloadUrl) {
            el.submitExternal.checked = true;
            el.submitExternalWrap.hidden = false;
            el.submitExternalUrl.value = meta.externalDownloadUrl;
        }
        state.formDirty = true;
    }

    function fillSubmitForm() {
        if (!state.meta) return;
        state.formDirty = false;
        /* A package whose config details exactly match a gallery listing has to
           say whether it is that listing's update before it can be sent, so the
           identity question is recomputed for every theme that opens. */
        resetIdentity(matchingGalleryListing());
        state.editIntent = '';
        syncEditIntent();
        /* The open theme's details are only ever suggestions: they show as
           placeholder text and vanish the moment someone types, so a new upload
           cannot inherit another listing's title, author or description. They
           become real values once the identity question sends the submitter
           down the update path. */
        setPlaceholder(el.submitTitle, state.meta.name);
        setPlaceholder(el.submitAuthor, state.meta.author);
        setPlaceholder(el.submitDesc, cleanThemeDescription(state.meta.desc));
        setPlaceholder(el.submitAuthorUrl, state.meta.authorUrl);
        setPlaceholder(el.submitExternalUrl, state.meta.externalDownloadUrl);
        clearSubmitFields();
        if (el.reuseAssets) {
            var cfgInfo = state.config && state.config.theme_info && typeof state.config.theme_info === 'object'
                ? state.config.theme_info
                : {};
            el.reuseAssets.checked = cfgInfo.reuseAssets !== false && state.meta.reuseAssets !== false;
        }
        if (el.editAck) el.editAck.checked = false;
        populateAuthorOptions();
        syncIdentity();
        updateUpdateNotice();
        syncPolicy();
        updateChecklist();
        /* A package opened before themes.json arrives cannot be matched against
           the gallery yet. Once the index lands, ask the identity question so
           an update is never filed as a brand-new theme. */
        if (!state.gallery.length && galleryIndexReady) {
            galleryIndexReady.then(function () {
                if (!state.meta || state.identity.answer) return;
                resetIdentity(matchingGalleryListing());
                syncIdentity();
                updateUpdateNotice();
                updateChecklist();
                if (state.mode === 'edit' || state.mode === 'submit') maybeAskEditIntent();
            });
        }
        if (state.mode === 'edit' || state.mode === 'submit') maybeAskEditIntent();
    }

    function setCheck(name, ok, detail) {
        /* The checklist left the Submit pane when the identity question and the
           listing tools took over that space. */
        if (!el.checklist) return;
        var item = el.checklist.querySelector('[data-check="' + name + '"]');
        if (!item) return;
        item.setAttribute('data-state', ok ? 'ok' : 'pending');
        var detailEl = item.querySelector('.studio-check-detail');
        if (detailEl) detailEl.textContent = detail;
    }

    function updateChecklist() {
        var configOk = !!state.config;
        setCheck('config', configOk, configOk ? 'config.json loaded' : 'Waiting for a theme');
        setCheck(
            'preview',
            state.previewOk,
            state.previewOk ? 'The Y1 preview rendered' : state.loading ? 'Rendering preview…' : 'Preview has not rendered yet'
        );
        var title = el.submitTitle.value.trim();
        var author = el.submitAuthor.value.trim();
        var detailsOk = !!(title && author);
        setCheck(
            'details',
            detailsOk,
            !identityDecided()
                ? 'Answer the question above first'
                : detailsOk
                  ? 'Title and author are ready'
                  : 'Add a title and author'
        );
        var referenced = state.assets.filter(function (asset) {
            return !!asset.value;
        });
        var missing = referenced.filter(function (asset) {
            return !!asset.localMissing;
        });
        var assetsOk = configOk && !missing.length;
        setCheck(
            'assets',
            assetsOk,
            !configOk
                ? 'Waiting for a theme'
                : missing.length
                  ? missing.length + (missing.length === 1 ? ' referenced file is missing' : ' referenced files are missing')
                  : referenced.length
                    ? referenced.length + ' referenced files found'
                    : 'No referenced files'
        );
    }

    /* —— Loading, empty state and toast —— */

    function setLoading(on, label) {
        state.loading = !!on;
        el.previewArea.classList.toggle('is-loading', !!on);
        el.previewLoading.hidden = !on;
        if (label) el.loadingLabel.textContent = label;
        updateChecklist();
    }

    function setLoadingLabel(label) {
        if (label) el.loadingLabel.textContent = label;
    }

    function hideEmpty() {
        el.empty.hidden = true;
        el.preview.hidden = false;
    }

    function showEmpty(title, text, kind) {
        var start = kind === 'start';
        if (el.empty) el.empty.dataset.kind = start ? 'start' : 'error';
        if (el.emptyEyebrow) el.emptyEyebrow.hidden = !start;
        el.emptyTitle.textContent = title;
        el.emptyText.textContent = text;
        /* The three ways in are only offered when nothing is open; an error keeps
           the card focused on what went wrong. */
        if (el.emptyActions) el.emptyActions.hidden = !start;
        if (el.emptyHint) el.emptyHint.hidden = !start;
        el.empty.hidden = false;
        el.preview.hidden = true;
    }

    function showPreviewError(err) {
        state.previewOk = false;
        setLoading(false);
        var message = (err && err.message) || 'The theme preview did not load.';
        showEmpty('Could not open this theme', message);
        toast(message);
        updateChecklist();
    }

    function toast(message) {
        if (!el.toast) return;
        el.toast.textContent = message;
        el.toast.classList.add('is-visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            el.toast.classList.remove('is-visible');
        }, 4200);
    }

    /* —— Local ZIP / folder import —— */

    function clearLocalState() {
        state.objectUrls.forEach(function (url) {
            try {
                URL.revokeObjectURL(url);
            } catch (e) {}
        });
        state.objectUrls = [];
        state.localMap = null;
        state.localFiles = [];
        state.localFileMap = Object.create(null);
    }

    function importZip(file) {
        if (!file) return;
        if (!confirmReplace('the ZIP “' + file.name + '”')) return;
        if (!window.JSZip) {
            toast('The ZIP reader did not load. Use "Open folder" instead.');
            return;
        }
        setLoading(true, 'Reading ' + file.name + '…');
        hideEmpty();
        var entries = [];
        window.JSZip.loadAsync(file)
            .then(function (zip) {
                var names = Object.keys(zip.files).filter(function (name) {
                    var entry = zip.files[name];
                    return (
                        entry &&
                        !entry.dir &&
                        name.charAt(0) !== '.' &&
                        !/(^|\/)__MACOSX(\/|$)/.test(name)
                    );
                });
                var chain = Promise.resolve();
                names.forEach(function (name, index) {
                    chain = chain.then(function () {
                        if (index % 12 === 0) {
                            setLoadingLabel('Reading ' + file.name + ' · ' + index + '/' + names.length);
                        }
                        return zip.files[name].async('blob').then(function (blob) {
                            entries.push({ path: name.replace(/\\/g, '/'), blob: blob });
                        });
                    });
                });
                return chain;
            })
            .then(function () {
                if (!entries.length) {
                    setLoading(false);
                    toast('That ZIP has no theme files in it. Pick the packaged theme archive, not an empty folder.');
                    return;
                }
                return openLocalEntries(entries, file.name.replace(/\.zip$/i, ''));
            })
            .catch(function (err) {
                setLoading(false);
                var raw = (err && err.message) || '';
                /* JSZip answers a truncated or non-ZIP file with a stack-trace
                   sentence and a link to its own docs. Say what went wrong and
                   what to do instead. */
                if (/end of central directory|not a zip|corrupt|checksum|invalid|unexpected/i.test(raw)) {
                    toast(
                        'That file is not a valid theme ZIP, or the download was cut short. Download it again, or use \u201cOpen folder\u201d to pick the unpacked theme folder.'
                    );
                    return;
                }
                toast(raw || 'Could not read that ZIP. Download it again, or use \u201cOpen folder\u201d instead.');
            });
    }

    function importFolderFiles(fileList) {
        var files = Array.prototype.slice.call(fileList || []);
        if (!files.length) return;
        if (!confirmReplace('a local theme folder')) return;
        var entries = files.map(function (file) {
            return {
                path: String(file.webkitRelativePath || file.name).replace(/\\/g, '/'),
                blob: file
            };
        });
        var fallback = entries[0].path.split('/')[0] || 'Local theme';
        openLocalEntries(entries, fallback);
    }

    async function openLocalEntries(entries, fallbackName) {
        if (!entries || !entries.length) {
            toast('No theme files were found.');
            return;
        }
        setLoading(true, 'Preparing preview…');
        hideEmpty();

        var prepared;
        try {
            prepared = await prepareLocalEntries(entries, fallbackName);
        } catch (err) {
            setLoading(false);
            toast((err && err.message) || 'Could not read that package.');
            if (!state.previewOk) {
                showEmpty('Could not open that package', (err && err.message) || 'No preview was produced.');
            }
            return;
        }

        if (window.Y1ThemePreview && typeof window.Y1ThemePreview.unmount === 'function') {
            window.Y1ThemePreview.unmount(el.preview);
        }
        clearLocalState();
        state.objectUrls = prepared.urls;
        state.localMap = prepared.map;
        state.localFiles = prepared.files;
        state.localFileMap = Object.create(null);
        prepared.files.forEach(function (entry) {
            state.localFileMap[entry.path.toLowerCase()] = entry.blob;
        });
        state.config = prepared.config;
        state.sourceType = 'local';
        /* Local packages resolve their own files (localMissing already covers
           gaps), so nothing from the gallery validation applies here. */
        state.missingAssetPaths = Object.create(null);
        state.missingAssetValues = Object.create(null);
        applyBlankSlots(state.config);
        state.configBase = cloneJson(state.config);
        state.folder = null;
        state.variant = '';
        /* Drafts belong to the gallery theme they were made in. */
        state.variantDrafts = Object.create(null);
        state.variantDraftsFolder = '';
        state.compactExpanded = false;
        bootModeRequest = null;
        state.meta = {
            name: prepared.name,
            author: prepared.author,
            authorUrl: prepared.authorUrl || '',
            desc: prepared.desc,
            externalDownloadUrl: prepared.externalDownloadUrl || '',
            cover: prepared.cover,
            fileCount: prepared.fileCount,
            bytes: prepared.bytes
        };
        state.baseCover = prepared.cover;
        state.previewOk = false;
        state.formDirty = false;
        state.dirty = false;
        state.swapOpen = false;
        hideY2FileManagerToast();
        resetAssetOverrides();
        rebuildAssets();
        hideEmpty();
        updateChrome();
        fillSubmitForm();
        updateChecklist();
        setMode('preview');
        syncUrl();

        try {
            await mountPreview({ freshView: true });
            toast('Opened ' + prepared.name + ' locally.');
        } catch (err) {
            showPreviewError(err);
        }
    }

    async function prepareLocalEntries(entries, fallbackName) {
        var clean = [];
        entries.forEach(function (entry) {
            if (!entry || !entry.blob) return;
            var path = String(entry.path || '')
                .replace(/\\/g, '/')
                .replace(/^\.\/+/, '')
                .replace(/^\/+/, '');
            if (!path || /(^|\/)__MACOSX(\/|$)/.test(path)) return;
            clean.push({ path: path, blob: entry.blob });
        });
        if (!clean.length) throw new Error('No theme files were found.');

        var rootInfo = findThemeRoot(clean);
        if (!rootInfo) throw new Error('No config.json was found in this package.');

        var root = rootInfo.root;
        var text = await rootInfo.config.blob.text();
        text = text.replace(/^\uFEFF/, '');
        var config;
        try {
            config = JSON.parse(text);
        } catch (e) {
            throw new Error('config.json is not valid JSON.');
        }
        if (!config || typeof config !== 'object' || Array.isArray(config)) {
            throw new Error('config.json is not a theme config.');
        }

        var scoped = [];
        clean.forEach(function (entry) {
            if (root && entry.path.indexOf(root) !== 0) return;
            var relative = root ? entry.path.slice(root.length) : entry.path;
            if (!relative) return;
            scoped.push({ path: relative, blob: entry.blob });
        });
        if (!scoped.length) throw new Error('The theme folder is empty.');

        var map = Object.create(null);
        var urls = [];
        scoped.forEach(function (entry) {
            var key = entry.path.toLowerCase();
            if (map[key]) return;
            var url = URL.createObjectURL(entry.blob);
            map[key] = url;
            urls.push(url);
        });

        var info = config.theme_info && typeof config.theme_info === 'object' ? config.theme_info : {};
        var name = String(info.title || config.title || '').trim() || guessThemeName(root, fallbackName);
        var author = String(info.author || config.author || '').trim();
        var desc = String(info.description || config.description || '').trim();
        var authorUrl = String(info.authorUrl || '').trim();
        var externalDownloadUrl = String(info.externalDownloadUrl || '').trim();
        var coverRel = String(config.themeCover || config.desktopWallpaper || config.globalWallpaper || '').trim();
        var cover = coverRel ? map[localKey('', coverRel)] || '' : '';
        var bytes = scoped.reduce(function (total, entry) {
            return total + (entry.blob && entry.blob.size ? entry.blob.size : 0);
        }, 0);

        return {
            config: config,
            map: map,
            urls: urls,
            files: scoped,
            name: name,
            author: author,
            authorUrl: authorUrl,
            desc: desc,
            externalDownloadUrl: externalDownloadUrl,
            cover: cover,
            fileCount: scoped.length,
            bytes: bytes
        };
    }

    function findThemeRoot(entries) {
        var configs = entries.filter(function (entry) {
            return /(^|\/)config\.json$/i.test(entry.path);
        });
        if (!configs.length) return null;
        configs.sort(function (a, b) {
            return configScore(a.path) - configScore(b.path);
        });
        var chosen = configs[0];
        var index = chosen.path.lastIndexOf('/');
        return {
            config: chosen,
            root: index === -1 ? '' : chosen.path.slice(0, index + 1)
        };
    }

    function configScore(path) {
        var value = '/' + String(path || '').replace(/\\/g, '/');
        var score = value.split('/').length;
        if (/\/_share\//i.test(value)) score += 100;
        if (/\/Variants\//i.test(value)) score += 20;
        if (/\/__MACOSX\//i.test(value)) score += 500;
        return score;
    }

    function guessThemeName(root, fallbackName) {
        var fromRoot = String(root || '')
            .replace(/\/+$/, '')
            .split('/')
            .filter(Boolean)
            .pop();
        return fromRoot || String(fallbackName || '').trim() || 'Untitled theme';
    }

    function formatBytes(bytes) {
        var value = Number(bytes) || 0;
        if (value < 1024) return value + ' B';
        if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB';
        return (value / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function fileCountLabel(count) {
        var value = Number(count) || 0;
        return value + (value === 1 ? ' file' : ' files');
    }

    /* —— Drag and drop —— */

    function hasFilePayload(event) {
        var dt = event.dataTransfer;
        if (!dt) return false;
        if (dt.types && dt.types.length) {
            for (var i = 0; i < dt.types.length; i += 1) {
                if (dt.types[i] === 'Files') return true;
            }
            return false;
        }
        return !!(dt.files && dt.files.length);
    }

    function showDrop() {
        el.drop.classList.add('is-visible');
        el.drop.setAttribute('aria-hidden', 'false');
    }

    function hideDrop() {
        el.drop.classList.remove('is-visible');
        el.drop.setAttribute('aria-hidden', 'true');
    }

    function onDrop(event) {
        event.preventDefault();
        dragDepth = 0;
        hideDrop();
        if (internalDragActive) return;
        closeOnboarding();
        var dt = event.dataTransfer;
        if (!dt) return;

        var items = dt.items ? Array.prototype.slice.call(dt.items) : [];
        var entries = [];
        items.forEach(function (item) {
            if (item.kind !== 'file' || typeof item.webkitGetAsEntry !== 'function') return;
            var entry = item.webkitGetAsEntry();
            if (entry) entries.push(entry);
        });

        if (entries.length === 1 && entries[0].isFile && /\.zip$/i.test(entries[0].name)) {
            entries[0].file(
                function (file) {
                    importZip(file);
                },
                function () {
                    toast('Could not read that ZIP.');
                }
            );
            return;
        }

        if (
            entries.some(function (entry) {
                return entry.isDirectory;
            })
        ) {
            collectDroppedEntries(entries)
                .then(function (list) {
                    return openLocalEntries(list, 'Dropped theme');
                })
                .catch(function (err) {
                    toast((err && err.message) || 'Could not read that folder.');
                });
            return;
        }

        var files = dt.files ? Array.prototype.slice.call(dt.files) : [];
        if (files.length === 1 && /\.zip$/i.test(files[0].name)) {
            importZip(files[0]);
            return;
        }
        if (files.length) {
            openLocalEntries(
                files.map(function (file) {
                    return { path: file.name, blob: file };
                }),
                'Dropped theme'
            );
        }
    }

    function collectDroppedEntries(entries) {
        return Promise.all(
            entries.map(function (entry) {
                return walkEntry(entry, '');
            })
        ).then(function (groups) {
            var all = [];
            groups.forEach(function (group) {
                all = all.concat(group);
            });
            return all;
        });
    }

    function walkEntry(entry, base) {
        return new Promise(function (resolve, reject) {
            if (entry.isFile) {
                entry.file(
                    function (file) {
                        resolve([{ path: String(base + file.name).replace(/\\/g, '/'), blob: file }]);
                    },
                    reject
                );
                return;
            }
            if (!entry.isDirectory) {
                resolve([]);
                return;
            }
            readAllEntries(entry.createReader())
                .then(function (children) {
                    return Promise.all(
                        children.map(function (child) {
                            return walkEntry(child, base + entry.name + '/');
                        })
                    );
                })
                .then(function (groups) {
                    var out = [];
                    groups.forEach(function (group) {
                        out = out.concat(group);
                    });
                    resolve(out);
                })
                .catch(reject);
        });
    }

    function readAllEntries(reader) {
        return new Promise(function (resolve, reject) {
            var all = [];
            function next() {
                reader.readEntries(function (batch) {
                    if (!batch.length) {
                        resolve(all);
                        return;
                    }
                    all = all.concat(Array.prototype.slice.call(batch));
                    next();
                }, reject);
            }
            next();
        });
    }

    /* —— Events —— */

    /* —— Which players a theme is listed for ——
       Y2 added a file manager icon to the home screen. A theme only counts as
       Y1 / Y2 when that icon is part of the package; with the slot left on the
       shared transparent placeholder the theme is Y1 only. The badge is read
       from the asset list rather than from the theme's gallery metadata, so an
       icon added or binned in the editor updates the claim immediately. */
    var FILE_MANAGER_ASSET = 'homePageConfig.fileManager';

    function fileManagerAsset() {
        return state.assetById ? state.assetById[FILE_MANAGER_ASSET] : null;
    }

    function assetByPath(path) {
        return state.assetById ? state.assetById[path] || null : null;
    }

    function assetHasArt(path) {
        var asset = assetByPath(path);
        if (!asset) return false;
        if (asset.placeholder || asset.empty || asset.missing || asset.missingFile) return false;
        var value = String(asset.value || '').trim();
        return !!value && !isPlaceholderValue(value);
    }

    function themeShipsFileManager() {
        return assetHasArt(FILE_MANAGER_ASSET);
    }

    /* Y2 3.2.8 draws its own File Manager glyph only when the key is absent.
       A slot that points at transparent.png is a real, packaged decision: the
       launcher keeps the gap instead. The Studio therefore treats a blank slot
       as defined, so a theme that intentionally has no File Manager artwork
       still carries the key and previews what the player will show. */
    function fileManagerSlotDefined() {
        var asset = fileManagerAsset();
        if (!asset) return false;
        if (asset.empty) return false;
        return !!String(asset.value || '').trim();
    }

    /* Unseen is the one documented case where a transparent File Manager slot
       is intentional: every core Home icon is blank, so Y2 is meant to show a
       fully blank grid. A lone transparent File Manager slot beside real Home
       artwork is not Y2-ready, even though the key is present. */
    function blankHomeSetIntentional() {
        var keys = ['nowPlaying', 'music', 'video', 'audiobooks', 'photos', 'settings', 'ebook'];
        var declared = 0;
        var painted = 0;
        keys.forEach(function (key) {
            var path = 'homePageConfig.' + key;
            var asset = assetByPath(path);
            if (!asset || asset.empty) return;
            declared += 1;
            if (assetHasArt(path)) painted += 1;
        });
        return declared > 0 && painted === 0;
    }

    function y2FileManagerStatus() {
        if (themeShipsFileManager()) return 'ready';
        if (!fileManagerSlotDefined()) return 'missing';
        return blankHomeSetIntentional() ? 'intentional' : 'blank';
    }

    function y2BluetoothStatus() {
        var home = assetByPath('homePageConfig.bluetooth');
        var setting = assetByPath('settingConfig.bluetooth');
        var homeHasArt = assetHasArt('homePageConfig.bluetooth');
        var settingHasArt = assetHasArt('settingConfig.bluetooth');
        var sameArt =
            homeHasArt &&
            settingHasArt &&
            String(home.value || '').trim() === String(setting.value || '').trim();
        if (settingHasArt && (!homeHasArt || !sameArt)) return 'y2';
        if (homeHasArt) return 'fallback';
        return 'missing';
    }

    function platformCopy() {
        if (!state.meta) {
            return {
                label: 'Y1 / Y2',
                title: 'Y2 compatibility',
                body: 'Open a theme to check the two assets Y2 needs on top of Y1.',
                action: '',
                rows: []
            };
        }
        if (!state.config) {
            return {
                label: 'Y1 / Y2',
                title: 'Y2 compatibility',
                body: 'Reading this theme to check its File Manager and Bluetooth assets.',
                action: '',
                rows: []
            };
        }

        var fm = y2FileManagerStatus();
        var bt = y2BluetoothStatus();
        var blocking = fm === 'blank' || fm === 'missing';
        var fmReady = fm === 'ready' || fm === 'intentional';
        var rows = [
            {
                key: 'fileManager',
                label: 'Y2 File Manager',
                state: fmReady ? 'ready' : fm === 'missing' ? 'missing' : 'warning',
                detail:
                    fm === 'ready'
                        ? 'A File Manager icon for Y2 is included.'
                        : fm === 'intentional'
                          ? 'All Home icons are blank on purpose on this theme.'
                          : 'This theme has no File Manager icon yet. Add one made for Y2.'
            },
            {
                key: 'bluetooth',
                label: 'Y2 Settings Bluetooth',
                state: bt === 'y2' ? 'ready' : 'warning',
                detail:
                    bt === 'y2'
                        ? 'A Settings Bluetooth icon made for Y2 is included.'
                        : bt === 'fallback'
                          ? 'This theme needs an icon for the Y2 Settings menu. The Y1 Home icon is being used for now.'
                          : 'This theme needs an icon for the Y2 Settings menu.'
            }
        ];
        var needsTwo = blocking && bt !== 'y2';
        var title = needsTwo
            ? 'Y2 needs two icons'
            : blocking
              ? 'Y2 needs a File Manager icon'
              : bt !== 'y2'
                ? 'Y2 needs a Settings Bluetooth icon'
                : 'Y2-ready theme';
        var body = needsTwo
            ? 'This theme needs two icons for Y2: one for File Manager and one for the Settings menu.'
            : blocking
              ? 'This theme needs a File Manager icon for Y2. Add one made for Y2.'
              : bt === 'y2'
                ? 'This theme has both Y2 icons: File Manager and Settings Bluetooth.'
                : 'This theme needs an icon for the Settings Bluetooth row on Y2. The Y1 Home icon is being used until you add one.';
        var actionKey = blocking ? 'fileManager' : bt !== 'y2' ? 'bluetooth' : 'fileManager';
        var action = blocking
            ? 'Add File Manager icon'
            : bt !== 'y2'
              ? 'Add Settings Bluetooth icon'
              : 'Review File Manager icon';
        /* Two independent gaps need two doors: the primary button fixes the
           File Manager slot, and the second targets the Settings icon. */
        var secondaryAction = blocking && bt !== 'y2' ? 'Add Settings Bluetooth icon' : '';
        return {
            label: fmReady ? 'Y1 / Y2' : 'Y1',
            title: title,
            body: body,
            action: action,
            actionKey: actionKey,
            secondaryAction: secondaryAction,
            rows: rows
        };
    }

    function refreshPlatformPopover() {
        var copy = platformCopy();
        if (el.platformPopTitle) el.platformPopTitle.textContent = copy.title;
        if (el.platformPopBody) el.platformPopBody.textContent = copy.body;
        if (el.platformCompatList) {
            el.platformCompatList.innerHTML = '';
            (copy.rows || []).forEach(function (row) {
                var item = document.createElement('div');
                item.className = 'studio-compat-row is-' + (row.state || 'neutral');
                item.setAttribute('role', 'listitem');
                var dot = document.createElement('span');
                dot.className = 'studio-compat-dot';
                dot.setAttribute('aria-hidden', 'true');
                var text = document.createElement('div');
                text.className = 'studio-compat-copy';
                var name = document.createElement('strong');
                name.textContent = row.label;
                var detail = document.createElement('p');
                detail.textContent = row.detail;
                text.appendChild(name);
                text.appendChild(detail);
                item.appendChild(dot);
                item.appendChild(text);
                el.platformCompatList.appendChild(item);
            });
        }
        if (el.platformFocus) {
            var label = el.platformFocus.querySelector('span');
            if (label && copy.action) label.textContent = copy.action;
            el.platformFocus.hidden = !copy.action;
            var secondary = document.getElementById('studio-platform-bluetooth');
            if (!secondary) {
                secondary = document.createElement('button');
                secondary.className = 'studio-btn';
                secondary.id = 'studio-platform-bluetooth';
                secondary.type = 'button';
                secondary.innerHTML =
                    '<i class="fa-solid fa-bluetooth" aria-hidden="true"></i><span>Add Settings Bluetooth icon</span>';
                secondary.addEventListener('click', function (event) {
                    event.preventDefault();
                    event.stopPropagation();
                    focusBluetoothAsset();
                });
                el.platformFocus.parentNode.insertBefore(secondary, el.platformFocus.nextSibling);
            }
            var secondaryLabel = secondary.querySelector('span');
            if (secondaryLabel && copy.secondaryAction) secondaryLabel.textContent = copy.secondaryAction;
            secondary.hidden = !copy.secondaryAction;
        }
    }

    function refreshPlatformChip() {
        var copy = platformCopy();
        if (el.platformLabel) el.platformLabel.textContent = copy.label;
        if (el.platformChip) {
            el.platformChip.title = copy.title + ' — ' + copy.body;
            el.platformChip.setAttribute('aria-label', copy.title + '. ' + copy.body);
            el.platformChip.classList.toggle('is-y1-only', copy.label === 'Y1');
        }
        refreshPlatformPopover();
    }

    function closePlatformPop() {
        if (!el.platformPop) return;
        el.platformPop.hidden = true;
        if (el.platformChip) el.platformChip.setAttribute('aria-expanded', 'false');
        el.platformPop.__pinned = false;
        syncY2FileManagerToast();
    }

    function openPlatformAudit() {
        if (!el.platformChip || !el.platformPop) return;
        refreshPlatformPopover();
        el.platformPop.hidden = false;
        el.platformPop.__pinned = true;
        /* The toast is a shortcut into this panel. Once the panel is open it
           would sit over the second action, so let the panel take the stage. */
        hideY2FileManagerToast();
        el.platformChip.setAttribute('aria-expanded', 'true');
        el.platformChip.focus({ preventScroll: true });
    }

    function focusBluetoothAsset() {
        if (!state.meta) {
            toast('Open a theme first.');
            return;
        }
        var settingId = 'settingConfig.bluetooth';
        var homeId = 'homePageConfig.bluetooth';
        /* Prefer the Y2 slot, even when it is empty: the point of this door is
           to add a Settings-specific icon, not to edit the Y1 Home artwork. */
        var id = state.assetById[settingId] ? settingId : homeId;
        if (!state.assetById[id]) {
            toast('This theme does not declare a Bluetooth asset slot.');
            return;
        }
        closePlatformPop();
        revealAssetInEdit(id, {
            relatedTitle: 'Bluetooth — Y1 Home & Y2 Settings',
            toolbarIds: [id, id === settingId ? homeId : settingId].filter(function (path) {
                return !!state.assetById[path];
            })
        });
    }

    function focusFileManagerAsset() {
        if (!state.meta) {
            toast('Open a theme first.');
            return;
        }
        var asset = fileManagerAsset();
        if (!asset) {
            toast('This theme does not declare a file manager icon slot.');
            return;
        }
        closePlatformPop();
        setMode('edit');
        var trayKey = 'asset:' + asset.section;
        if (!state.openTrays[trayKey]) {
            state.openTrays[trayKey] = true;
            renderAssets();
        }
        selectAsset(asset.id, { reveal: true });
        var row = null;
        each(el.assetList ? el.assetList.querySelectorAll('[data-asset-id]') : [], function (candidate) {
            if (candidate.getAttribute('data-asset-id') === asset.id) row = candidate;
        });
        if (!row) {
            toast('Open the ' + asset.section + ' group to find ' + asset.label + '.');
            return;
        }
        window.setTimeout(function () {
            try {
                row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } catch (_) {}
            row.classList.add('is-platform-focus');
            window.setTimeout(function () {
                row.classList.remove('is-platform-focus');
            }, 2600);
        }, 60);
    }

    function setupPlatformBadge() {
        if (!el.platformChip || !el.platformPop) return;
        var wrap = el.platformChip.parentNode;
        var hoverTimer = 0;

        function show(pin) {
            window.clearTimeout(hoverTimer);
            refreshPlatformPopover();
            el.platformPop.hidden = false;
            el.platformChip.setAttribute('aria-expanded', 'true');
            if (pin) el.platformPop.__pinned = true;
            /* The shortcut toast would cover the panel's second action. */
            hideY2FileManagerToast();
        }

        function hide(force) {
            if (el.platformPop.__pinned && !force) return;
            window.clearTimeout(hoverTimer);
            closePlatformPop();
        }

        el.platformChip.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            if (!el.platformPop.hidden && el.platformPop.__pinned) hide(true);
            else show(true);
        });

        wrap.addEventListener('pointerenter', function () {
            show(false);
        });

        wrap.addEventListener('pointerleave', function () {
            window.clearTimeout(hoverTimer);
            hoverTimer = window.setTimeout(function () { hide(false); }, 170);
        });

        el.platformPop.addEventListener('pointerenter', function () {
            window.clearTimeout(hoverTimer);
        });

        el.platformPop.addEventListener('focusin', function () {
            window.clearTimeout(hoverTimer);
        });

        el.platformPop.addEventListener('focusout', function (event) {
            if (wrap.contains(event.relatedTarget)) return;
            hoverTimer = window.setTimeout(function () { hide(false); }, 130);
        });

        document.addEventListener('click', function (event) {
            if (el.platformPop.hidden) return;
            if (wrap.contains(event.target)) return;
            hide(true);
        });

        document.addEventListener('keydown', function (event) {
            if (event.key !== 'Escape' || el.platformPop.hidden) return;
            hide(true);
            el.platformChip.focus();
        });

        if (el.platformFocus) {
            el.platformFocus.addEventListener('click', function (event) {
                event.preventDefault();
                event.stopPropagation();
                var copy = platformCopy();
                if (copy.actionKey === 'bluetooth') {
                    focusBluetoothAsset();
                    return;
                }
                if (y2FileManagerStatus() === 'blank' || y2FileManagerStatus() === 'missing') {
                    closePlatformPop();
                    openY2FileManagerModal();
                } else {
                    focusFileManagerAsset();
                }
            });
        }
    }

    /* —— Y2 File Manager guided toast & modal ——
       When a gallery theme lacks homePageConfig.fileManager, invite its author
       to add the Y2 icon in a focused helper modal supporting every insertion
       method (file picker, from another theme, paste, drop, blank 166×166 PNG),
       then jump straight to Submit pre-set as an existing-theme update. */
    function hideY2FileManagerToast() {
        if (el.y2Toast) el.y2Toast.hidden = true;
    }

    function syncY2FileManagerToast() {
        if (!el.y2Toast) return;
        var fm = y2FileManagerStatus();
        var bt = y2BluetoothStatus();
        /* An all-blank Home is a deliberate design, not a broken File Manager
           slot; leave it to the compatibility panel rather than nagging. */
        var fmNeeds = fm !== 'ready' && fm !== 'intentional';
        var btNeeds = bt !== 'y2' && fm !== 'intentional';
        var show =
            state.sourceType === 'gallery' &&
            !!state.folder &&
            (fmNeeds || btNeeds) &&
            state.y2ToastDismissedFolder !== state.folder &&
            !(el.y2Modal && !el.y2Modal.hidden) &&
            (!el.platformPop || el.platformPop.hidden);
        if (show) {
            var title = fmNeeds && btNeeds
                ? 'Y2 needs two icons'
                : fmNeeds
                  ? 'Y2 needs a File Manager icon'
                  : 'Y2 Settings needs its own Bluetooth icon';
            var body = fmNeeds && btNeeds
                ? 'This theme needs a File Manager icon and a Settings Bluetooth icon for Y2.'
                : fmNeeds
                  ? 'This theme needs a File Manager icon for Y2.'
                  : 'This theme needs an icon for the Settings Bluetooth row on Y2. The Y1 Home icon is being used for now.';
            var titleEl = el.y2Toast.querySelector('.studio-y2-toast-copy strong');
            var bodyEl = el.y2Toast.querySelector('.studio-y2-toast-copy span');
            if (titleEl) titleEl.textContent = title;
            if (bodyEl) bodyEl.textContent = body;
            if (el.y2ToastOpen) {
                var label = el.y2ToastOpen.querySelector('span');
                if (label) label.textContent = 'Review Y2 assets';
                var icon = el.y2ToastOpen.querySelector('i');
                if (icon) icon.className = 'fa-solid fa-list-check';
            }
        }
        el.y2Toast.hidden = !show;
    }

    function syncY2FileManagerModal() {
        if (!el.y2Modal || el.y2Modal.hidden) return;
        var asset = fileManagerAsset();
        var ready = fileManagerSlotDefined() && asset && asset.url;
        var blank = ready && !themeShipsFileManager();
        if (el.y2ModalThemeName) {
            el.y2ModalThemeName.textContent = (state.meta && state.meta.name) || state.folder || 'this theme';
        }
        if (el.y2ModalDropzone) el.y2ModalDropzone.classList.toggle('is-ready', !!ready);
        if (el.y2ModalPreview) {
            el.y2ModalPreview.innerHTML = '';
            if (ready) {
                var img = document.createElement('img');
                img.src = asset.url;
                img.alt = 'File Manager icon preview';
                el.y2ModalPreview.appendChild(img);
            } else {
                el.y2ModalPreview.innerHTML =
                    '<i class="fa-regular fa-folder-open" aria-hidden="true"></i><span>No icon yet</span>';
            }
        }
        if (el.y2ModalStatus) {
            el.y2ModalStatus.textContent = ready
                ? blank
                    ? 'No File Manager icon is shown here. Add one made for Y2, or keep it blank.'
                    : 'File Manager icon ready for Y2 (' + assetFileLabel(asset) + ').'
                : 'Choose a File Manager icon made for Y2, or keep it blank.';
        }
        if (el.y2ModalSubmit) {
            el.y2ModalSubmit.disabled = !ready;
        }
    }

    function openY2FileManagerModal() {
        if (!el.y2Modal || !state.meta) return;
        hideY2FileManagerToast();
        el.y2Modal.hidden = false;
        syncY2FileManagerModal();
        window.setTimeout(function () {
            if (el.y2ModalReplace) el.y2ModalReplace.focus({ preventScroll: true });
        }, 40);
    }

    function closeY2FileManagerModal() {
        if (!el.y2Modal || el.y2Modal.hidden) return;
        el.y2Modal.hidden = true;
    }

    function setupY2FileManagerHelper() {
        if (el.y2ToastOpen) {
            el.y2ToastOpen.addEventListener('click', function (event) {
                /* Otherwise the same click reaches the document handler that
                   dismisses a pinned platform popover. */
                event.preventDefault();
                event.stopPropagation();
                hideY2FileManagerToast();
                openPlatformAudit();
            });
        }
        if (el.y2ToastClose) {
            el.y2ToastClose.addEventListener('click', function () {
                state.y2ToastDismissedFolder = state.folder || '';
                hideY2FileManagerToast();
            });
        }
        if (el.y2ModalX) el.y2ModalX.addEventListener('click', closeY2FileManagerModal);
        if (el.y2ModalClose) el.y2ModalClose.addEventListener('click', closeY2FileManagerModal);
        if (el.y2Modal) {
            el.y2Modal.addEventListener('click', function (event) {
                if (event.target === el.y2Modal) closeY2FileManagerModal();
            });
        }
        if (el.y2ModalReplace) {
            el.y2ModalReplace.addEventListener('click', function () {
                openAssetPicker(FILE_MANAGER_ASSET);
            });
        }
        if (el.y2ModalTheme) {
            el.y2ModalTheme.addEventListener('click', function () {
                openThemePicker(FILE_MANAGER_ASSET);
            });
        }
        if (el.y2ModalPaste) {
            el.y2ModalPaste.addEventListener('click', function () {
                pasteIntoAsset(FILE_MANAGER_ASSET);
            });
        }
        if (el.y2ModalTemplate) {
            /* "Keep Blank" writes the shared transparent placeholder into
               homePageConfig.fileManager instead of downloading a template: the
               package then tells Y2 not to draw its own File Manager glyph. */
            el.y2ModalTemplate.addEventListener('click', function () {
                blankAsset(FILE_MANAGER_ASSET);
                syncY2FileManagerModal();
            });
        }
        if (el.y2ModalDropzone) {
            el.y2ModalDropzone.addEventListener('dragover', function (event) {
                event.preventDefault();
                event.stopPropagation();
                el.y2ModalDropzone.classList.add('is-dragover');
            });
            el.y2ModalDropzone.addEventListener('dragleave', function () {
                el.y2ModalDropzone.classList.remove('is-dragover');
            });
            el.y2ModalDropzone.addEventListener('drop', function (event) {
                event.preventDefault();
                event.stopPropagation();
                el.y2ModalDropzone.classList.remove('is-dragover');
                var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
                if (file) replaceAssetFromFile(FILE_MANAGER_ASSET, file);
            });
        }
        document.addEventListener('paste', function (event) {
            if (!el.y2Modal || el.y2Modal.hidden) return;
            var items = event.clipboardData && event.clipboardData.items ? Array.prototype.slice.call(event.clipboardData.items) : [];
            var imageItem = items.find(function (item) {
                return item.kind === 'file' && /^image\//.test(item.type);
            });
            if (!imageItem) return;
            var file = imageItem.getAsFile();
            if (!file) return;
            event.preventDefault();
            replaceAssetFromFile(FILE_MANAGER_ASSET, file);
        });
        if (el.y2ModalSubmit) {
            el.y2ModalSubmit.addEventListener('click', function () {
                if (!fileManagerSlotDefined()) return;
                closeY2FileManagerModal();
                var listing = state.identity.listing || matchingGalleryListing() || (state.folder ? state.byFolder[state.folder] : null);
                if (listing) state.identity.listing = listing;
                state.identity.answer = 'own';
                state.identity.changeDetails = 'yes';
                state.ownUpdate = true;
                applyOwnDetails();
                syncIdentity();
                updateUpdateNotice();
                setMode('submit');
                window.setTimeout(function () {
                    if (el.submitBtn) el.submitBtn.focus({ preventScroll: true });
                }, 120);
            });
        }
    }

    /* —— Preview As ————————————————————————————————————————————————————
       One picker chooses the model layout and, for stock software, the release
       whose menu tree the preview draws: a theme works on every firmware, the
       menus belong to the launcher. */
    function stockPreviewTargets(device) {
        var cat = window.Y1FirmwareCatalog;
        var model = cat && typeof cat.model === 'function' ? cat.model(device) : null;
        if (!model || !model.versions) return [];
        return model.versions
            .slice()
            .reverse()
            .map(function (version) {
                return {
                    id: device + ':' + version.id,
                    group: device === 'y1' ? 'Innioasis Y1' : 'Innioasis Y2',
                    label: version.label || device.toUpperCase() + ' ' + version.id,
                    device: device,
                    firmware: version.id,
                    version: version
                };
            });
    }

    function previewTargets() {
        var out = [
            {
                id: 'both',
                group: 'Quick',
                label: 'Unified — Y2 layout with the Y1 Bluetooth row',
                device: 'both',
                firmware: state.firmwareVersions.y2,
                version: null
            }
        ];
        out = out.concat(stockPreviewTargets('y2'));
        out = out.concat(stockPreviewTargets('y1'));
        /* Launcher mods are separate targets: their menu tree comes from their
           own build (Better-Y on 3.1.2, Koensayr on 3.0.x, Rockbox on the
           stock or Better-Y launcher it installs), not from the release
           number alone. */
        var cat = window.Y1FirmwareCatalog;
        var launchers = cat && cat.launchers ? cat.launchers : [];
        out = out.concat(
            launchers.map(function (mod) {
                return {
                    id: mod.id,
                    group: 'Other launchers',
                    label: mod.label,
                    device: mod.device,
                    firmware: mod.id,
                    baseFirmware: mod.base,
                    launcher: true,
                    solar: mod.solar === true,
                    version: null
                };
            })
        );
        return out;
    }

    function activePreviewTarget() {
        var targets = previewTargets();
        for (var i = 0; i < targets.length; i += 1) {
            if (targets[i].id === state.previewTargetId) return targets[i];
        }
        return targets[1] || targets[0];
    }

    /* A launcher target is chosen by name, but the simulator reads the model's
       firmware key. Keep the two in step so a restored "Solar" label can never
       paint the stock Y1 Home tree while the picker says Solar. */
    function syncPreviewTargetFirmware() {
        if (!state.previewTargetId || state.previewTargetId === 'both') return;
        var targets = previewTargets();
        for (var i = 0; i < targets.length; i += 1) {
            var target = targets[i];
            if (target.id !== state.previewTargetId) continue;
            if ((target.device === 'y1' || target.device === 'y2') && target.firmware) {
                state.previewDeviceMode = target.device;
                state.firmwareVersions[target.device] = target.firmware;
            }
            return;
        }
    }

    function firmwareVersionsFor(modelId) {
        var cat = window.Y1FirmwareCatalog;
        var model = cat && typeof cat.model === 'function' ? cat.model(modelId) : null;
        return model && model.versions ? model.versions.slice() : [];
    }

    function compareFirmwareVersions(a, b) {
        var left = String(a).split('.').map(Number);
        var right = String(b).split('.').map(Number);
        for (var i = 0; i < Math.max(left.length, right.length); i += 1) {
            var x = left[i] || 0;
            var y = right[i] || 0;
            if (x !== y) return x > y ? 1 : -1;
        }
        return 0;
    }

    /* Which assets this theme uses that the chosen release does not draw yet:
       the honest answer to “will my theme look complete on this firmware?”. */
    function firmwareAssetGaps(version, modelId) {
        var cat = window.Y1FirmwareCatalog;
        if (!version || !cat || typeof cat.assetMinimum !== 'function') return [];
        return (state.assets || []).filter(function (asset) {
            var min = cat.assetMinimum(modelId, asset.path);
            if (min === undefined) return false;
            if (min === null) return true;
            return compareFirmwareVersions(min, version.id) > 0;
        });
    }

    function renderFirmwareControl() {
        if (!el.firmwareSelect) return;
        var targets = previewTargets();
        var current = activePreviewTarget();
        var signature =
            targets
                .map(function (target) {
                    return target.id;
                })
                .join('|') +
            '|' +
            current.id;
        if (el.firmwareSelect.getAttribute('data-signature') !== signature) {
            el.firmwareSelect.innerHTML = '';
            var groups = [];
            targets.forEach(function (target) {
                var group = null;
                for (var i = 0; i < groups.length; i += 1) {
                    if (groups[i].label === target.group) group = groups[i];
                }
                if (!group) {
                    group = document.createElement('optgroup');
                    group.label = target.group;
                    groups.push(group);
                    el.firmwareSelect.appendChild(group);
                }
                var option = document.createElement('option');
                option.value = target.id;
                option.textContent = target.label;
                if (target.id === current.id) option.selected = true;
                group.appendChild(option);
            });
            el.firmwareSelect.setAttribute('data-signature', signature);
        }
        el.firmwareSelect.disabled = !targets.length;
        var modelId = current.device === 'y1' ? 'y1' : 'y2';
        var cat = window.Y1FirmwareCatalog;
        var stock =
            current.version ||
            (cat && typeof cat.version === 'function' ? cat.version(modelId, current.firmware) : null);
        var versions = firmwareVersionsFor(modelId);
        var latestId = versions.length ? versions[versions.length - 1].id : '';
        var atLatest = !!(stock && stock.id === latestId);
        if (stock && stock.launcher) atLatest = true;
        if (el.firmwareState) {
            var showBadge = !!stock && !atLatest && current.id !== 'both';
            el.firmwareState.hidden = !showBadge;
            el.firmwareState.textContent = showBadge ? 'Older launcher' : '';
        }
        var isSolar = !!(stock && stock.solar === true);
        if (el.solarBarsControl) el.solarBarsControl.hidden = !isSolar;
        if (el.solarBars && isSolar) {
            var solarMode = nowPlayingBarsFromConfig();
            el.solarBars.value = solarMode;
            el.solarBarsControl.title =
                'Solar theme option: title, artist, album, track count and action rows in Now Playing. Preview-only for stock and Better-Y, whose launchers do not read this key.';
        }
        if (!el.firmwareSummary) return;
        var parts = [current.label];
        if (stock && stock.date) parts.push('released ' + stock.date);
        if (current.device === 'both') parts.push('Y2 layout with the Y1 Bluetooth row');
        if (stock) {
            var comparison = stock.launcher ? cat.version(modelId, stock.baseFirmware) : stock;
            var gaps = firmwareAssetGaps(comparison, modelId).length;
            if (gaps) {
                parts.push(
                    gaps === 1
                        ? '1 asset in this theme appears only in a later release'
                        : gaps + ' assets in this theme appear only in later releases'
                );
            } else if (state.assets && state.assets.length) {
                parts.push('every asset this theme uses is drawn by this release');
            }
        }
        el.firmwareSummary.textContent = parts.join(' · ');
    }

    function nowPlayingBarsFromConfig() {
        var cfg = state.config || {};
        var blocks = [cfg.solarConfig, cfg.playerConfig];
        for (var i = 0; i < blocks.length; i += 1) {
            var block = blocks[i];
            if (!block || !Object.prototype.hasOwnProperty.call(block, 'nowPlayingInfoBars')) continue;
            var mode = String(block.nowPlayingInfoBars || 'default').trim().toLowerCase();
            if (mode === 'none' || mode === 'off' || mode === 'disabled' || mode === 'false') return 'none';
            if (mode === 'item' || mode === 'matchitem' || mode === 'match_item') return 'item';
            return 'default';
        }
        return 'default';
    }

    /* Solar is the one launcher that reads this theme key. Writing it here
       keeps the setting in the package, unlike the preview-only status
       visibility switches which mirror launcher preferences. */
    function setNowPlayingBarsMode(mode) {
        if (mode !== 'default' && mode !== 'none' && mode !== 'item') mode = 'default';
        ensureSolarPreviewTarget();
        writePath(state.config, 'solarConfig.nowPlayingInfoBars', mode);
        markDirty();
        renderFirmwareControl();
        var stuck = 'Now Playing bars: ' + (mode === 'none' ? 'none' : mode === 'item' ? 'matching item rows' : 'translucent') + '.';
        toast(stuck);
        var api = el.preview ? el.preview._y1TpApi : null;
        var view = api && typeof api.currentView === 'function' ? api.currentView() : '';
        mountPreview({ preserveScreen: true })
            .then(function () {
                if (view && view !== 'home') {
                    var next = el.preview ? el.preview._y1TpApi : null;
                    if (next && typeof next.showView === 'function') {
                        try { next.showView(view); } catch (e) {}
                    }
                }
            })
            .catch(function () {});
    }


    function applyPreviewControlsToSimulator() {
        syncPreviewTargetFirmware();
        renderFirmwareControl();
        each(document.querySelectorAll('[data-preview-device]'), function (btn) {
            var active = btn.getAttribute('data-preview-device') === state.previewDeviceMode;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        var api = el.preview ? el.preview._y1TpApi : null;
        if (api && typeof api.setPreviewOptions === 'function') {
            try {
                api.setPreviewOptions({
                    deviceMode: state.previewDeviceMode,
                    firmware: state.firmwareVersions
                });
            } catch (e) {}
        }
        /* The Solar-only status/artwork controls are part of the Edit pane,
           which can already be built before the reader picks Solar. Refresh
           them here so switching to Solar reveals the config toggles. */
        renderStatusEditor();
    }

    function setupPreviewControls() {
        if (el.firmwareSelect) {
            el.firmwareSelect.addEventListener('change', function () {
                var targets = previewTargets();
                var chosen = null;
                for (var i = 0; i < targets.length; i += 1) {
                    if (targets[i].id === el.firmwareSelect.value) chosen = targets[i];
                }
                if (!chosen) return;
                state.previewTargetId = chosen.id;
                state.previewDeviceMode = chosen.device;
                if (chosen.device === 'y1') state.firmwareVersions.y1 = chosen.firmware;
                else if (chosen.firmware) state.firmwareVersions.y2 = chosen.firmware;
                savePreviewPrefs();
                applyPreviewControlsToSimulator();
                scheduleWorkspaceSave(150);
            });
        }
        if (el.solarBars) {
            el.solarBars.addEventListener('change', function () {
                setNowPlayingBarsMode(el.solarBars.value);
            });
        }
        each(document.querySelectorAll('[data-preview-device]'), function (btn) {
            btn.addEventListener('click', function () {
                var nextMode = btn.getAttribute('data-preview-device') || 'both';
                if (nextMode !== 'both' && nextMode !== 'y2' && nextMode !== 'y1') nextMode = 'both';
                var previous = activePreviewTarget();
                state.previewDeviceMode = nextMode;
                if (nextMode === 'both') {
                    state.previewTargetId = 'both';
                } else {
                    /* Leaving a launcher target returns that device to its
                       stock release, not to a menu the launcher does not have. */
                    var firmware =
                        previous.device === nextMode && previous.baseFirmware
                            ? previous.baseFirmware
                            : state.firmwareVersions[nextMode];
                    state.previewTargetId = nextMode + ':' + firmware;
                    state.firmwareVersions[nextMode] = firmware;
                }
                savePreviewPrefs();
                applyPreviewControlsToSimulator();
                scheduleWorkspaceSave(150);
            });
        });
        if (el.mismatchAsNew) {
            el.mismatchAsNew.addEventListener('click', function () {
                var keptTitle = el.submitTitle ? el.submitTitle.value : '';
                var keptAuthor = el.submitAuthor ? el.submitAuthor.value : '';
                var keptDesc = el.submitDesc ? el.submitDesc.value : '';
                var keptUrl = el.submitAuthorUrl ? el.submitAuthorUrl.value : '';
                state.identity.answer = 'other';
                state.identity.changeDetails = '';
                state.ownUpdate = false;
                syncIdentity();
                if (el.submitTitle) el.submitTitle.value = keptTitle;
                if (el.submitAuthor) el.submitAuthor.value = keptAuthor;
                if (el.submitDesc) el.submitDesc.value = keptDesc;
                if (el.submitAuthorUrl) el.submitAuthorUrl.value = keptUrl;
                updateUpdateNotice();
                syncIdentityMismatch();
                updateChecklist();
                toast('Switched to submitting as your own new theme.');
            });
        }
    }

    /* Phones, square Passport/Titan screens and tall foldable covers get a
       labelled overflow menu instead of six shrinking icon buttons. The menu
       is created here, not in each localized HTML shell, so every language
       gets the same responsive chrome. */
    function setupResponsiveChrome() {
        if (document.querySelector('.studio-more')) return;
        var actions = document.querySelector('.studio-command-actions');
        var stage = document.querySelector('.studio-stage');

        function closeMoreMenu() {
            if (!el.moreMenu || !el.moreButton) return;
            el.moreMenu.hidden = true;
            el.moreButton.setAttribute('aria-expanded', 'false');
        }

        function runMoreAction(action) {
            closeMoreMenu();
            if (action === 'themes') {
                if (el.openTheme) el.openTheme.click();
            } else if (action === 'zip') {
                if (el.zipInput) el.zipInput.click();
            } else if (action === 'folder') {
                if (el.folderInput) el.folderInput.click();
            } else if (action === 'try') {
                if (!state.meta) {
                    toast('Open a theme first.');
                    return;
                }
                if (el.tryDevice) el.tryDevice.click();
            } else if (action === 'save-picker') {
                saveTheme('picker');
            } else if (action === 'save-device') {
                if (el.save) el.save.click();
            } else if (action.indexOf('save-') === 0) {
                saveTheme(action.slice(5));
            } else if (action === 'help') {
                if (el.helpBtn) el.helpBtn.click();
            }
        }

        if (actions) {
            var wrap = document.createElement('div');
            wrap.className = 'studio-more';

            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'studio-more-btn';
            button.id = 'studio-more-btn';
            button.setAttribute('aria-label', 'More Studio actions');
            button.setAttribute('aria-haspopup', 'menu');
            button.setAttribute('aria-expanded', 'false');
            button.setAttribute('title', 'More Studio actions');
            button.innerHTML = '<i class="fa-solid fa-bars" aria-hidden="true"></i>';

            var menu = document.createElement('div');
            menu.className = 'studio-more-menu';
            menu.id = 'studio-more-menu';
            menu.setAttribute('role', 'menu');
            menu.setAttribute('aria-labelledby', 'studio-more-btn');
            menu.hidden = true;

            function addItem(action, icon, label, detail) {
                var item = document.createElement('button');
                item.type = 'button';
                item.className = 'studio-more-item';
                item.setAttribute('role', 'menuitem');
                item.setAttribute('data-studio-more-action', action);
                item.innerHTML =
                    '<i class="fa-solid ' + icon + '" aria-hidden="true"></i>' +
                    '<span><strong>' + label + '</strong><small>' + detail + '</small></span>';
                item.addEventListener('click', function () {
                    runMoreAction(action);
                });
                menu.appendChild(item);
                return item;
            }

            addItem('themes', 'fa-palette', 'Choose a theme', 'Start from a gallery template or switch themes.');
            addItem('zip', 'fa-file-zipper', 'Open ZIP from device', 'Inspect and edit a theme package on this device.');
            addItem('folder', 'fa-folder-open', 'Open theme folder', 'Edit an unpacked theme folder without zipping it.');
            addItem('try', 'fa-mobile-screen-button', 'Try on Device', 'Copy the open theme to a connected Y1 or Y2 over USB.');
            var sep = document.createElement('div');
            sep.className = 'studio-more-sep';
            sep.setAttribute('role', 'separator');
            menu.appendChild(sep);
            addItem(
                'save-picker',
                'fa-folder-open',
                'Save ZIP to…',
                'Pick a folder or drive for this PC, Mac, phone, tablet, iPhone, iPad, USB stick or mounted player.'
            );
            addItem(
                'save-device',
                'fa-download',
                'Quick download',
                'Use this browser’s Downloads folder, then move the ZIP wherever you need it.'
            );
            var destinationsHead = document.createElement('div');
            destinationsHead.className = 'studio-more-heading';
            destinationsHead.textContent = 'SAVE A COPY FOR';
            menu.appendChild(destinationsHead);
            var destinations = document.createElement('div');
            destinations.className = 'studio-more-save-grid';
            [
                ['pc', 'fa-desktop', 'PC or Mac', 'Choose any folder on this computer.'],
                ['usb', 'fa-usb', 'Player / USB', 'Choose the mounted Y1, Y2 or USB drive.'],
                ['android-phone', 'fa-mobile-screen', 'Android phone', 'Download, then copy the folder from Downloads.'],
                ['android-tablet', 'fa-tablet-screen-button', 'Android tablet', 'Download, then copy the folder from Downloads.'],
                ['iphone', 'fa-mobile-screen-button', 'iPhone', 'Download, unpack in Files, then transfer the folder.'],
                ['ipad', 'fa-tablet-screen-button', 'iPad', 'Download, unpack in Files, then transfer the folder.'],
                ['watch', 'fa-clock', 'Apple Watch', 'Download and move the ZIP from your phone when ready.'],
                ['tv', 'fa-tv', 'Smart TV', 'Download and use the TV’s file picker or USB route.'],
                ['fridge', 'fa-box', 'Smart Fridge', 'Download, then use its USB or gallery install route.']
            ].forEach(function (entry) {
                var chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'studio-more-destination';
                chip.setAttribute('role', 'menuitem');
                chip.setAttribute('title', entry[3]);
                chip.innerHTML =
                    '<i class="fa-solid ' + entry[1] + '" aria-hidden="true"></i><span>' + entry[2] + '</span>';
                chip.addEventListener('click', function () {
                    runMoreAction('save-' + entry[0]);
                });
                destinations.appendChild(chip);
            });
            menu.appendChild(destinations);
            var sepSave = document.createElement('div');
            sepSave.className = 'studio-more-sep';
            sepSave.setAttribute('role', 'separator');
            menu.appendChild(sepSave);
            addItem('help', 'fa-circle-question', 'How Studio works', 'Open the quick-start guide, tour and keyboard/touch tips.');

            var discord = document.createElement('a');
            discord.className = 'studio-more-item';
            discord.setAttribute('role', 'menuitem');
            discord.href = 'https://discord.gg/zHrT2zrcek';
            discord.target = '_blank';
            discord.rel = 'noopener noreferrer';
            discord.innerHTML =
                '<i class="fa-brands fa-discord" aria-hidden="true"></i>' +
                '<span><strong>Get help on Discord</strong><small>Ask the community when a package or device misbehaves.</small></span>';
            discord.addEventListener('click', closeMoreMenu);
            menu.appendChild(discord);

            wrap.appendChild(button);
            wrap.appendChild(menu);
            /* The overflow control belongs to the mode bar, not to a second
               command row underneath it. Wrap the tablist (leaving its ARIA
               role intact) so More sits flush with Preview / Edit / Upload. */
            var modes = document.querySelector('.studio-modes');
            if (modes && modes.parentNode) {
                var modebar = document.createElement('div');
                modebar.className = 'studio-modebar';
                modes.parentNode.insertBefore(modebar, modes);
                modebar.appendChild(modes);
                modebar.appendChild(wrap);
            } else {
                actions.appendChild(wrap);
            }
            document.body.classList.add('has-studio-more');

            el.moreButton = button;
            el.moreMenu = menu;

            button.addEventListener('click', function (event) {
                event.stopPropagation();
                var open = menu.hidden;
                menu.hidden = !open;
                button.setAttribute('aria-expanded', open ? 'true' : 'false');
                if (open) {
                    var first = menu.querySelector('.studio-more-item');
                    if (first) window.setTimeout(function () { first.focus({ preventScroll: true }); }, 20);
                }
            });

            document.addEventListener('click', function (event) {
                if (!wrap.contains(event.target)) closeMoreMenu();
            });
            document.addEventListener('keydown', function (event) {
                if (event.key === 'Escape' && !menu.hidden) {
                    closeMoreMenu();
                    button.focus({ preventScroll: true });
                }
            });
        }

        /* Compact Edit keeps the player on screen. The rail names what is
           visible and gives a one-tap route to the full wheel in Preview. */
        if (stage && el.previewArea && !document.querySelector('.studio-preview-rail-head')) {
            var rail = document.createElement('div');
            rail.className = 'studio-preview-rail-head';
            rail.innerHTML =
                '<span><i class="fa-solid fa-eye" aria-hidden="true"></i>Live preview <em>screen only</em></span>';
            var expand = document.createElement('button');
            expand.type = 'button';
            expand.className = 'studio-preview-rail-expand';
            expand.setAttribute('aria-label', 'Open the full player preview');
            expand.innerHTML =
                '<i class="fa-solid fa-up-right-and-down-left-from-center" aria-hidden="true"></i><span>Expand</span>';
            expand.addEventListener('click', function () {
                closeMoreMenu();
                setMode('preview');
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
            rail.appendChild(expand);
            stage.insertBefore(rail, el.previewArea);
        }
    }

    function bindEvents() {
        ensureEditIntentElements();
        ensureChangeSummaryField();
        setupResponsiveChrome();
        setupAssetListEvents();
        setupPreviewAssetFocus();
        setupPlatformBadge();
        setupY2FileManagerHelper();
        setupPreviewControls();
        applyPreviewControlsToSimulator();
        /* Once a theme has a changed asset, attribute or detail, leaving the
           page is always asked about first. The recovery copy is a safety net,
           not a reason to close an edit session without a word. */
        window.addEventListener('beforeunload', function (event) {
            if (!isDirty()) return;
            event.preventDefault();
            event.returnValue = '';
        });

        each(document.querySelectorAll('[data-mode-btn]'), function (btn) {
            btn.addEventListener('click', function () {
                /* The mode tabs are the way out of the phone theme picker. */
                closeThemeChooser();
                setMode(btn.getAttribute('data-mode-btn'));
            });
        });

        /* Below 760px the inspector is its own surface, so the gallery list it
           owns disappears with it in Preview mode. Without this button a phone
           that already has a theme open could never swap to another one. */
        if (el.openTheme) {
            el.openTheme.addEventListener('click', function () {
                if (document.body.classList.contains('studio-chooser')) {
                    closeThemeChooser();
                    setMode('preview');
                    return;
                }
                document.body.classList.add('studio-chooser');
                el.openTheme.setAttribute('aria-expanded', 'true');
                state.swapOpen = true;
                if (el.swapPanel) el.swapPanel.hidden = false;
                setMode('preview');
                window.setTimeout(function () {
                    if (el.themeFilter) el.themeFilter.focus({ preventScroll: true });
                }, 80);
            });
        }

        el.startEdit.addEventListener('click', function () {
            if (!state.meta) {
                toast('Open a theme first.');
                return;
            }
            setMode('edit');
        });
        el.editBack.addEventListener('click', function () {
            setMode('preview');
        });
        el.editSubmit.addEventListener('click', function () {
            setMode('submit');
        });

        if (el.openZipBar) {
            el.openZipBar.addEventListener('click', function () {
                el.zipInput.click();
            });
        }
        el.openZip.addEventListener('click', function () {
            el.zipInput.click();
        });
        el.openFolder.addEventListener('click', function () {
            el.folderInput.click();
        });
        el.zipInput.addEventListener('change', function () {
            var file = el.zipInput.files && el.zipInput.files[0];
            el.zipInput.value = '';
            if (file) importZip(file);
        });
        el.folderInput.addEventListener('change', function () {
            if (el.folderInput.files && el.folderInput.files.length) importFolderFiles(el.folderInput.files);
            el.folderInput.value = '';
        });

        el.themeFilter.addEventListener('input', function () {
            clearTimeout(filterTimer);
            filterTimer = setTimeout(function () {
                populateThemeSelect(el.themeFilter.value);
            }, 120);
        });
        el.themeSelect.addEventListener('change', function () {
            var next = el.themeSelect.value;
            if (!next) return;
            var theme = state.byFolder[next];
            if (!confirmReplace('“' + ((theme && theme.name) || next) + '”')) {
                updateThemeSelectValue();
                return;
            }
            loadGalleryTheme(next);
        });

        [el.submitTitle, el.submitAuthor, el.submitDesc, el.submitAuthorUrl, el.submitExternalUrl].forEach(function (field) {
            field.addEventListener('input', function () {
                state.formDirty = true;
                markDirty();
                updateUpdateNotice();
                syncIdentityMismatch();
                syncPolicy();
                updateChecklist();
            });
        });

        el.submitExternal.addEventListener('change', function () {
            el.submitExternalWrap.hidden = !el.submitExternal.checked;
            state.formDirty = true;
            markDirty();
            if (el.submitExternal.checked) el.submitExternalUrl.focus();
        });

        /* —— Edit intent ——
           The main path asks on the way into Edit. These controls keep that
           answer visible and reversible without returning to Submit. */
        var editIntentChange = document.getElementById('studio-edit-intent-change');
        if (editIntentChange) {
            editIntentChange.addEventListener('click', function () {
                openEditIntentModal();
            });
        }
        var editIntentOwn = document.getElementById('studio-edit-intent-own');
        if (editIntentOwn) {
            editIntentOwn.addEventListener('click', function () {
                chooseEditIntent('own');
            });
        }
        var editIntentStart = document.getElementById('studio-edit-intent-start');
        if (editIntentStart) {
            editIntentStart.addEventListener('click', function () {
                chooseEditIntent('starting');
            });
        }
        ['studio-edit-intent-x', 'studio-edit-intent-cancel'].forEach(function (id) {
            var button = document.getElementById(id);
            if (button) button.addEventListener('click', function () { closeEditIntentModal(true); });
        });
        var editIntentModal = document.getElementById('studio-edit-intent-modal');
        if (editIntentModal) {
            editIntentModal.addEventListener('click', function (event) {
                if (event.target === editIntentModal) closeEditIntentModal(true);
            });
        }
        document.addEventListener('keydown', function (event) {
            if (event.key !== 'Escape' || !state.editIntentOpen) return;
            closeEditIntentModal(true);
        });

        /* —— Identity question ——
           Answering it is what tells the studio which kind of submission this
           is, so each answer sets the intent and the details in one step. */

        each(document.querySelectorAll('[data-identity-own]'), function (button) {
            button.addEventListener('click', function () {
                var mine = button.getAttribute('data-identity-own') === 'yes';
                state.identity.answer = mine ? 'own' : 'other';
                state.identity.changeDetails = '';
                state.ownUpdate = false;
                clearSubmitFields();
                if (mine) {
                    /* The author confirmed the listing is theirs, so the package
                       is an update until they say otherwise: the details stay
                       as listed and the listing tools replace the question. */
                    state.identity.changeDetails = 'no';
                    state.ownUpdate = true;
                    applyOwnDetails();
                }
                syncIdentity();
                updateUpdateNotice();
                markDirty();
                if (!mine) {
                    toast('Send it as your own theme: fill in your own title and author.');
                    if (el.submitTitle) el.submitTitle.focus();
                }
            });
        });

        if (el.identityReset) {
            el.identityReset.addEventListener('click', function () {
                clearSubmitFields();
                resetIdentity(state.identity.listing);
                syncIdentity();
                updateUpdateNotice();
            });
        }

        el.submitBtn.addEventListener('click', function () {
            submitTheme();
        });

        if (el.save) el.save.addEventListener('click', function () { saveTheme('download'); });
        if (el.tryDevice) el.tryDevice.addEventListener('click', openTryOnDeviceModal);
        if (el.tryDeviceX) el.tryDeviceX.addEventListener('click', closeTryOnDeviceModal);
        if (el.tryDeviceClose) el.tryDeviceClose.addEventListener('click', closeTryOnDeviceModal);
        if (el.tryDeviceModal) {
            el.tryDeviceModal.addEventListener('click', function (event) {
                if (event.target === el.tryDeviceModal) closeTryOnDeviceModal();
            });
        }
        if (el.trySelectFolder) el.trySelectFolder.addEventListener('click', pickThemesFolderAndTry);
        if (el.tryChangeFolder) el.tryChangeFolder.addEventListener('click', pickThemesFolderAndTry);
        if (el.tryCopyAgain) {
            el.tryCopyAgain.addEventListener('click', function () {
                if (state.tryDeviceHandle) copyThemeToDeviceHandle(state.tryDeviceHandle);
                else pickThemesFolderAndTry();
            });
        }
        if (el.trySaveFallback) {
            el.trySaveFallback.addEventListener('click', function () {
                closeTryOnDeviceModal();
                saveTheme('download');
            });
        }
        each(document.querySelectorAll('[data-studio-save]'), function (button) {
            button.addEventListener('click', function () { saveTheme('download'); });
        });
        if (el.swap) {
            el.swap.addEventListener('click', function () {
                state.swapOpen = !state.swapOpen;
                if (el.swapPanel) el.swapPanel.hidden = !state.swapOpen;
                if (state.swapOpen && el.themeFilter) el.themeFilter.focus();
            });
        }
        [el.emptyZip, el.emptyFolder].forEach(function (button) {
            if (!button) return;
            button.addEventListener('click', function () {
                if (button === el.emptyZip) el.zipInput.click();
                else el.folderInput.click();
            });
        });

        [el.submitOpenZip, el.submitOpenFolder].forEach(function (button) {
            if (!button) return;
            button.addEventListener('click', function () {
                if (button === el.submitOpenZip) el.zipInput.click();
                else el.folderInput.click();
            });
        });

        window.addEventListener('dragenter', function (event) {
            if (!hasThemeFilePayload(event)) return;
            event.preventDefault();
            dragDepth += 1;
            showDrop();
        });
        window.addEventListener('dragover', function (event) {
            if (!hasThemeFilePayload(event)) return;
            event.preventDefault();
            if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
        });
        window.addEventListener('dragleave', function (event) {
            if (!hasThemeFilePayload(event)) return;
            dragDepth = Math.max(0, dragDepth - 1);
            if (!dragDepth) hideDrop();
        });
        window.addEventListener('drop', onDrop);
        setupVariantControls();
        window.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') {
                hideDrop();
                closeTryOnDeviceModal();
                closeY2FileManagerModal();
            }
        });
        if (el.assetList) {
            el.assetList.addEventListener(
                'scroll',
                function () {
                    scheduleWorkspaceSave(240);
                },
                { passive: true }
            );
        }
        /* A debounced write can still be pending when the tab goes away; closing
           the lid mid-edit should not cost the last asset change, and a reload
           must keep the row, screen and launcher the reader was on. */
        window.addEventListener('pagehide', function () {
            writeWorkspaceNow();
            if (recoveryTimer) saveRecoveryNow();
        });
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState !== 'hidden') return;
            writeWorkspaceNow();
            if (recoveryTimer) saveRecoveryNow();
        });
        if (el.recoveryDiscard) el.recoveryDiscard.addEventListener('click', discardRecovery);
        if (el.recoveryDismiss) el.recoveryDismiss.addEventListener('click', hideRecoveryBanner);
    }

    /* —— Managing a listing: update and removal ——

       These two used to be separate pages (upload.html, report-theme.html).
       They live in the Studio now because the Studio already knows which theme
       is open, who is editing it and what its current details are. Listing
       text is edited in the same form as the rest of the theme, so there is
       no second text box pretending to be a separate tool. */

    function manageSection() {
        return document.getElementById('studio-manage');
    }

    function setManageStatus(message, ok, prUrl, folderHint) {
        var status = document.getElementById('studio-manage-status');
        if (!status) return;
        status.textContent = message || '';
        status.classList.toggle('is-error', ok === false);
        status.classList.toggle('is-ok', ok === true);
        var track = trackingUrlFor(prUrl, folderHint || state.folder);
        if (message && track) {
            var link = document.createElement('a');
            link.href = track;
            link.target = '_blank';
            link.rel = 'noopener';
            link.textContent = 'Track this request';
            status.appendChild(document.createTextNode(' '));
            status.appendChild(link);
            status.appendChild(contactLink('Email', 'mailto:itsryanspecter@gmail.com?subject=' + encodeURIComponent('Theme submission ' + (prUrl || '')), false));
            status.appendChild(contactLink('Discord', 'https://discord.gg/zHrT2zrcek', true));
        }
    }

    function contactLink(label, href, blank) {
        var a = document.createElement('a');
        a.href = href;
        a.textContent = label;
        a.className = 'studio-manage-contact';
        if (blank) {
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
        }
        return a;
    }

    /* Pull requests are tracked on our own page: it reads the merge state from
       GitHub, keeps the submitter off GitHub unless they want the details, and
       links straight into Theme Studio's Preview tab for the submitted theme. */
    function trackingUrlFor(prUrl, folderHint) {
        var match = String(prUrl || '').match(/\/pull\/(\d+)/);
        if (!match) return '';
        var url = '/submission.html?pr=' + match[1];
        var folder = String(folderHint || '').trim();
        if (folder) url += '&folder=' + encodeURIComponent(folder);
        return url;
    }

    async function postManageForm(path, form) {
        var response = await uploadRequest(path, { method: 'POST', body: form });
        var payload = await response.json().catch(function () {
            return {};
        });
        if (!response.ok) throw new Error(payload.error || payload.message || 'The request failed (' + response.status + ').');
        return payload;
    }


    function galleryThemeForManage() {
        if (!state.folder) return null;
        return state.byFolder[state.folder] || null;
    }

    function syncManageVisibility() {
        var section = manageSection();
        if (!section) return;
        var listing = state.sourceType === 'gallery' ? galleryThemeForManage() : null;
        /* The update, text and removal tools are the author's, so they only
           appear once the question above has been answered with "Yes, I made
           it"; everyone else sees the new-theme path instead. */
        section.hidden = !listing || state.identity.answer !== 'own';
        if (!listing) return;
        var nameEl = section.querySelector('[data-manage-name]');
        if (nameEl) nameEl.textContent = listing.name || state.folder;
        var authorEl = section.querySelector('[data-manage-author]');
        if (authorEl) authorEl.textContent = listing.author ? 'by ' + listing.author : '';
        var hint = section.querySelector('[data-manage-hint]');
        if (hint) {
            hint.textContent = listing.sourceType === 'external'
                ? 'This entry points at a download on the author’s own page. Ask us to correct or remove the listing.'
                : 'Updates and takedowns go to a maintainer as a pull request.';
        }
        var updateBtn = section.querySelector('[data-manage-update]');
        if (updateBtn) updateBtn.hidden = listing.sourceType === 'external';
    }

    function openManage(panel) {
        var section = manageSection();
        if (!section) return;
        setMode('submit');
        if (!section.hidden) {
            clearSubmitScrollTimer();
            section.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }
        var which = panel === 'remove' ? panel : '';
        section.querySelector('[data-manage-remove-form]').hidden = which !== 'remove';
        if (which === 'remove') {
            var confirmName = section.querySelector('#studio-remove-confirm-name');
            if (confirmName) confirmName.focus();
        }
    }

    function setupManage() {
        var pane = document.getElementById('pane-submit');
        if (!pane || manageSection()) return;
        var anchor = pane.querySelector('.studio-package');

        var section = document.createElement('section');
        section.className = 'studio-manage';
        section.id = 'studio-manage';
        section.hidden = true;
        section.innerHTML = [
            '<div class="studio-manage-head">',
            '  <p class="studio-eyebrow"><i class="fa-solid fa-screwdriver-wrench" aria-hidden="true"></i> Your listing</p>',
            '  <h2>Manage <span data-manage-name translate="no" data-i18n-skip></span></h2>',
            '  <p class="studio-manage-author" data-manage-author translate="no" data-i18n-skip></p>',
            '  <p class="studio-hint" data-manage-hint></p>',
            '</div>',
            '<div class="studio-manage-actions">',
            '  <button class="studio-btn studio-btn--primary" type="button" data-manage-update><i class="fa-solid fa-pen" aria-hidden="true"></i>Edit this theme</button>',
            '  <button class="studio-btn" type="button" data-manage-remove><i class="fa-solid fa-xmark" aria-hidden="true"></i>Request removal</button>',
            '</div>',
            '<button class="studio-mini-btn" type="button" data-manage-reset>',
            '  <i class="fa-solid fa-rotate-left" aria-hidden="true"></i>Change answer',
            '</button>',

            '<form class="studio-manage-form" data-manage-remove-form hidden>',
            '  <div class="studio-field">',
            '    <label for="studio-remove-reason">Why should it come down?</label>',
            '    <select id="studio-remove-reason">',
            '      <option value="author request">I am the author and I want it removed</option>',
            '      <option value="copyright">It uses work I own without permission</option>',
            '      <option value="wrong details">The listing credits the wrong person or title</option>',
            '      <option value="other">Something else</option>',
            '    </select>',
            '  </div>',
            '  <div class="studio-field">',
            '    <label for="studio-remove-notes">What should the maintainer know?</label>',
            '    <textarea id="studio-remove-notes" rows="3" maxlength="600" placeholder="Links or details that help us check this"></textarea>',
            '  </div>',
            '  <div class="studio-form-grid">',
            '    <div class="studio-field">',
            '      <label for="studio-remove-requester">Your name or handle</label>',
            '      <input id="studio-remove-requester" type="text" maxlength="80" autocomplete="name" />',
            '    </div>',
            '    <div class="studio-field">',
            '      <label for="studio-remove-email">Contact email</label>',
            '      <input id="studio-remove-email" type="email" autocomplete="email" placeholder="you@example.com" />',
            '    </div>',
            '  </div>',
            '  <div class="studio-form-grid">',
            '    <div class="studio-field">',
            '      <label for="studio-remove-confirm-name">Type the listed title to confirm</label>',
            '      <input id="studio-remove-confirm-name" type="text" translate="no" data-i18n-skip />',
            '    </div>',
            '    <div class="studio-field">',
            '      <label for="studio-remove-confirm-author">Type the listed author to confirm</label>',
            '      <input id="studio-remove-confirm-author" type="text" translate="no" data-i18n-skip />',
            '    </div>',
            '  </div>',
            '  <label class="studio-inline-check">',
            '    <input id="studio-remove-optout" type="checkbox" />',
            '    <span>Do not block this theme’s files from being uploaded again later</span>',
            '  </label>',
            '  <label class="studio-inline-check">',
            '    <input id="studio-remove-reuse-optout" type="checkbox" checked />',
            '    <span>Do not let other themes reuse this artwork if the theme is restored or re-uploaded</span>',
            '  </label>',
            '  <div class="studio-manage-buttons">',
            '    <button class="studio-btn studio-btn--danger" type="submit">Ask for removal</button>',
            '    <button class="studio-btn" type="button" data-manage-cancel>Cancel</button>',
            '  </div>',
            '</form>',

            '<p class="studio-manage-status" id="studio-manage-status" role="status" aria-live="polite"></p>'
        ].join('\n');

        /* The card takes the identity question's place at the top of the pane,
           above the cover and the theme title. */
        var identityCard = el.identity;
        if (identityCard && identityCard.parentNode === pane) pane.insertBefore(section, identityCard.nextSibling);
        else if (anchor && anchor.parentNode === pane) pane.insertBefore(section, anchor);
        else pane.insertBefore(section, pane.firstChild);

        var removeForm = section.querySelector('[data-manage-remove-form]');

        function closeForms() {
            removeForm.hidden = true;
        }

        section.querySelector('[data-manage-update]').addEventListener('click', function () {
            closeForms();
            applyOwnDetails();
            state.ownUpdate = true;
            state.identity.changeDetails = 'yes';
            syncIdentity();
            updateUpdateNotice();
            if (el.submitTitle) el.submitTitle.focus();
            setManageStatus('The update keeps this listing’s folder, so it replaces the theme in place once a maintainer merges it.', true);
        });

        section.querySelector('[data-manage-remove]').addEventListener('click', function () {
            var listing = galleryThemeForManage() || {};
            section.querySelector('#studio-remove-confirm-name').value = '';
            section.querySelector('#studio-remove-confirm-author').value = '';
            removeForm.hidden = false;
            section.querySelector('#studio-remove-notes').placeholder = 'The listed title is “' + (listing.name || state.folder) + '”.';
            section.querySelector('#studio-remove-confirm-name').focus();
            setManageStatus('');
        });

        each(section.querySelectorAll('[data-manage-cancel]'), function (button) {
            button.addEventListener('click', function () {
                closeForms();
                setManageStatus('');
            });
        });

        var resetAnswer = section.querySelector('[data-manage-reset]');
        if (resetAnswer) {
            resetAnswer.addEventListener('click', function () {
                closeForms();
                setManageStatus('');
                clearSubmitFields();
                resetIdentity(state.identity.listing);
                syncIdentity();
                updateUpdateNotice();
                markDirty();
            });
        }

        removeForm.addEventListener('submit', async function (event) {
            event.preventDefault();
            var folder = state.folder;
            if (!folder) return;
            var listing = galleryThemeForManage() || {};
            var reason = section.querySelector('#studio-remove-reason').value;
            var notes = section.querySelector('#studio-remove-notes').value.trim();
            var requester = section.querySelector('#studio-remove-requester').value.trim();
            var email = section.querySelector('#studio-remove-email').value.trim();
            var confirmName = section.querySelector('#studio-remove-confirm-name').value.trim();
            var confirmAuthor = section.querySelector('#studio-remove-confirm-author').value.trim();
            if (!email) {
                setManageStatus('Add an email so we can check with you before taking anything down.', false);
                return;
            }
            if (!confirmName) {
                setManageStatus('Type the listed title to confirm.', false);
                return;
            }
            setManageStatus('Sending the request…', true);
            try {
                var form = new FormData();
                form.set('folder', folder);
                form.set('reason', [reason, notes].filter(Boolean).join(' — '));
                form.set('requester', requester || listing.author || '');
                form.set('confirmName', confirmName);
                if (confirmAuthor) form.set('confirmAuthor', confirmAuthor);
                form.set('contactEmail', email);
                form.set('confirmContactEmail', email);
                form.set('clientSubmittedAt', clientIsoTimestamp(new Date()));
                if (section.querySelector('#studio-remove-optout').checked) form.set('blacklistOptOut', '1');
                form.set('assetReuseOptOut', section.querySelector('#studio-remove-reuse-optout').checked ? '1' : '0');
                var payload = await postManageForm('/api/removal-request', form);
                var remPr = payload && payload.prUrl ? String(payload.prUrl) : '';
                var remTrack = trackingUrlFor(remPr, folder);
                setManageStatus(
                    'Sent. Nothing comes down until a maintainer has read and merged the request.',
                    true,
                    remPr,
                    folder
                );
                announceSupportNote('removal', {
                    themeName: listing.name || folder,
                    linkUrl: remTrack || remPr,
                    linkLabel: remTrack ? 'Track this request' : 'View pull request'
                });
            } catch (err) {
                setManageStatus((err && err.message) || 'The request did not go through.', false);
            }
        });

        syncManageVisibility();
    }

    /* Show the completion confirmation inside the toolbar donations appeal modal
       whenever donations are enabled. If the visitor has turned donations off,
       openY1DonatePanel returns without opening anything. */
    function announceSupportNote(kind, details) {
        try {
            var opts = details && typeof details === 'object' ? Object.assign({}, details) : {};
            var delayMs = typeof opts.delayMs === 'number' ? opts.delayMs : 250;
            delete opts.delayMs;
            opts.action = kind;
            var trigger = function () {
                try {
                    if (typeof window.openY1DonatePanel === 'function') {
                        window.openY1DonatePanel(opts);
                    } else if (typeof window.Y1SupportNote === 'function') {
                        window.Y1SupportNote(kind, opts);
                    }
                } catch (e) {}
            };
            if (delayMs > 0) window.setTimeout(trigger, delayMs);
            else trigger();
        } catch (e) {}
    }

    function encodePath(path) {
        return String(path || '')
            .split('/')
            .filter(Boolean)
            .map(encodeURIComponent)
            .join('/');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
