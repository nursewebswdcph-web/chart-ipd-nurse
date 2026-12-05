/* ==========================================================================
   ui-theme.js – presentation helpers for the Clinical Telemetry UI.
   Touches NO application state, handlers or form data.
   - Lucide icon rendering (1.75px stroke) with Font Awesome fallback
   - Tinted icon badges on section / form headings
   - Auto-collapse of the form sidebar on small screens
   ========================================================================== */
(function () {
    'use strict';

    var STROKE = 1.75;

    /* Font Awesome class (from script.js form registry) -> Lucide icon */
    var FA_TO_LUCIDE = {
        'fa-flask-vial': 'flask-conical',
        'fa-clipboard-user': 'clipboard-list',
        'fa-baby': 'baby',
        'fa-user-tag': 'tags',
        'fa-children': 'users',
        'fa-person-falling': 'footprints',
        'fa-bed': 'bed-double',
        'fa-chalkboard-user': 'presentation',
        'fa-list-check': 'list-checks',
        'fa-notes-medical': 'notebook-pen',
        'fa-door-open': 'door-open',
        'fa-apple-whole': 'apple'
    };

    /* Heading text -> icon (first match wins). Applied to static headings only. */
    var HEADING_ICONS = [
        [/ข้อมูลทั่วไป/, 'id-card'],
        [/ประวัติอาการ/, 'stethoscope'],
        [/แบบแผนสุขภาพ/, 'heart-pulse'],
        [/การตรวจร่างกาย/, 'stethoscope'],
        [/สภาพจิตใจ/, 'brain'],
        [/แบบแผนการดำรงชีวิต/, 'activity'],
        [/ประวัติในอดีต/, 'history'],
        [/สภาพสังคม/, 'house'],
        [/คำแนะนำ/, 'message-square-text'],
        [/ความสามารถในการปฏิบัติ/, 'accessibility'],
        [/Braden|แผลกดทับ/, 'bed-double'],
        [/Morse|MAAS|พลัดตกหกล้ม/, 'footprints'],
        [/ตรวจทางห้องปฏิบัติการ/, 'flask-conical'],
        [/จำแนกผู้ป่วย/, 'tags'],
        [/แรกรับ/, 'clipboard-list'],
        [/Focus List|ปัญหาสุขภาพ/, 'list-checks'],
        [/Progress Note|บันทึกทางการพยาบาล/, 'notebook-pen'],
        [/แนะนำการปฏิบัติตัว/, 'presentation']
    ];

    function ready() { return !!(window.lucide && window.lucide.icons); }

    function pascal(name) {
        return name.split('-').map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join('');
    }

    /* Returns an inline <svg> string for a Lucide icon, or '' if unavailable */
    window.uiIcon = function (name, cls) {
        if (!ready()) return '';
        var node = window.lucide.icons[pascal(name)];
        if (!node || typeof window.lucide.createElement !== 'function') return '';
        var el = window.lucide.createElement(node);
        el.setAttribute('stroke-width', STROKE);
        el.setAttribute('class', 'lucide' + (cls ? ' ' + cls : ''));
        return el.outerHTML;
    };

    /* Sidebar icon: Lucide if loaded, otherwise the original Font Awesome icon */
    window.uiFormIcon = function (faClass) {
        var key = String(faClass || '').split(/\s+/).filter(function (c) { return FA_TO_LUCIDE[c]; })[0];
        var svg = key ? window.uiIcon(FA_TO_LUCIDE[key]) : '';
        return svg || '<i class="fa-solid ' + (faClass || '') + '"></i>';
    };

    /* ---- DOM enhancement ------------------------------------------------ */
    var scheduled = false, running = false;

    function addHeadingBadges() {
        var heads = document.querySelectorAll(
            'main form [class*="border-l-4"] > h4, main h2[class*="font-black"]'
        );
        heads.forEach(function (h) {
            if (h.dataset.uiIc || h.closest('.a4-page') || h.querySelector('i[class*="fa-"], svg') || h.hasAttribute('x-text') || h.hasAttribute('x-html')) return;
            var text = h.textContent || '';
            var icon = null;
            for (var i = 0; i < HEADING_ICONS.length; i++) {
                if (HEADING_ICONS[i][0].test(text)) { icon = HEADING_ICONS[i][1]; break; }
            }
            h.dataset.uiIc = '1';
            if (!icon) return;
            var badge = document.createElement('span');
            badge.className = 'ui-badge';
            badge.setAttribute('aria-hidden', 'true');
            badge.innerHTML = '<i data-lucide="' + icon + '"></i>';
            if (h.tagName === 'H4') {
                // section heading: badge sits before the heading inside its flex wrapper
                h.parentNode.insertBefore(badge, h);
            } else {
                h.insertBefore(badge, h.firstChild);
            }
        });
    }

    function render() {
        scheduled = false;
        if (running) return;
        running = true;
        try {
            addHeadingBadges();
            if (ready()) {
                window.lucide.createIcons({ attrs: { 'stroke-width': STROKE, 'aria-hidden': 'true' } });
            }
        } catch (e) { /* purely cosmetic – never break the app */ }
        running = false;
    }

    function schedule() {
        if (scheduled || running) return;
        scheduled = true;
        (window.requestAnimationFrame || setTimeout)(render);
    }

    /* ---- Responsive sidebar -------------------------------------------- */
    function syncSidebar(collapse) {
        try {
            var data = window.Alpine && window.Alpine.$data(document.body);
            if (data && 'isSidebarCollapsed' in data) data.isSidebarCollapsed = collapse;
        } catch (e) { /* ignore */ }
    }

    function init() {
        document.body.classList.add('ui-clinical');
        schedule();
        new MutationObserver(function () { schedule(); })
            .observe(document.body, { childList: true, subtree: true });

        if (window.matchMedia) {
            var mq = window.matchMedia('(max-width: 1023px)');
            var onChange = function (e) { syncSidebar(e.matches); };
            if (mq.addEventListener) mq.addEventListener('change', onChange);
            else if (mq.addListener) mq.addListener(onChange);
            // Alpine may already be running; retry briefly until body data exists
            var tries = 0;
            (function apply() {
                var ok = false;
                try { ok = !!(window.Alpine && window.Alpine.$data(document.body)); } catch (e) {}
                if (ok) { if (mq.matches) syncSidebar(true); schedule(); }
                else if (tries++ < 20) setTimeout(apply, 150);
            })();
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
