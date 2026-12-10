/* ==========================================================================
   ফাইল লোকেশন: scholars/tree.js
   বিবরণ: মনীষীদের সিলসিলা — পাবলিক ট্রি, সার্চ ও তথ্য প্যানেল।
   ডেটা: Firestore 'scholars' কালেকশন। খালি থাকলে demo-data.json দেখায়।
   ========================================================================== */

(function () {
    'use strict';

    const COLLECTION = 'scholars';
    const DEMO_URL = 'demo-data.json';

    const state = {
        people: [],
        byId: new Map(),
        childrenOf: new Map(),
        expanded: new Set(),
        rootId: null,
        activeId: null,
        isDemo: true
    };

    let els = {};

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    /* ── সূচি তৈরি ───────────────────────────────────────────── */
    function buildIndex() {
        state.byId.clear();
        state.childrenOf.clear();

        state.people.forEach(p => {
            if (!p || !p.id) return;
            state.byId.set(String(p.id), p);
            if (!state.childrenOf.has(String(p.id))) state.childrenOf.set(String(p.id), []);
        });

        state.people.forEach(p => {
            const teachers = Array.isArray(p.teachers) ? p.teachers : [];
            teachers.forEach(tid => {
                if (!state.byId.has(String(tid))) return;
                const list = state.childrenOf.get(String(tid));
                if (list && !list.includes(p)) list.push(p);
            });
        });
    }

    function roots() {
        return state.people.filter(p => {
            const teachers = Array.isArray(p.teachers) ? p.teachers : [];
            return teachers.every(tid => !state.byId.has(String(tid)));
        });
    }

    function studentsOf(id) {
        return state.childrenOf.get(String(id)) || [];
    }

    function teacherList(person) {
        return (Array.isArray(person.teachers) ? person.teachers : [])
            .map(t => state.byId.get(String(t)))
            .filter(Boolean);
    }

    /* ── ট্রি আঁকা ────────────────────────────────────────────── */
    function nodeHtml(person, seen) {
        const kids = studentsOf(person.id).filter(k => !seen.has(String(k.id)));
        const open = state.expanded.has(String(person.id));
        const active = state.activeId === String(person.id);

        return '<div class="sch-node">' +
            '<div class="sch-row' + (active ? ' is-active' : '') + '">' +
                '<button type="button" class="sch-toggle' + (kids.length ? '' : ' isEmpty') +
                    '" data-toggle="' + esc(person.id) + '" aria-label="শাখা খুলুন বা বন্ধ করুন">' +
                    (open ? '▾' : '▸') + '</button>' +
                '<button type="button" class="sch-name-btn" data-open="' + esc(person.id) + '">' +
                    esc(person.name || 'নামহীন') +
                    (person.death ? '<small>' + esc(person.death) + '</small>' : '') +
                '</button>' +
                '<button type="button" class="sch-info" data-open="' + esc(person.id) +
                    '" title="সংক্ষিপ্ত পরিচিতি">i</button>' +
            '</div>' +
            (kids.length && open
                ? '<div class="sch-children">' +
                    kids.map(k => nodeHtml(k, new Set([...seen, String(person.id)]))).join('') +
                  '</div>'
                : '') +
        '</div>';
    }

    function renderTree() {
        if (!state.people.length) {
            els.tree.innerHTML = '<div class="sch-loading">কোনো তথ্য পাওয়া যায়নি। পোর্টাল থেকে তথ্য যোগ করুন।</div>';
            els.count.textContent = '';
            return;
        }

        if (state.rootId && state.byId.has(String(state.rootId))) {
            const root = state.byId.get(String(state.rootId));
            els.tree.innerHTML = nodeHtml(root, new Set());
            els.count.textContent = 'কেন্দ্রে: ' + (root.name || '') + ' — “সব শাখা” চাপলে পুরো তালিকা ফিরে আসবে।';
            return;
        }

        const list = roots();
        els.tree.innerHTML = list.map(r => nodeHtml(r, new Set())).join('');
        els.count.textContent = list.length
            ? state.people.length + ' জন মনীষী, ' + list.length + 'টি শাখা'
            : '';
    }

    function renderSearch(q) {
        const query = q.trim().toLowerCase();
        if (query.length < 2) {
            renderTree();
            return;
        }

        const hits = state.people.filter(p => {
            const hay = [p.name, p.field, p.place, p.death].filter(Boolean).join(' ').toLowerCase();
            return hay.includes(query);
        });

        els.count.textContent = hits.length ? hits.length + 'টি নাম মিলেছে' : 'কোনো নাম মেলেনি';

        els.tree.innerHTML = hits.length
            ? hits.map(p =>
                '<div class="sch-node"><div class="sch-row' + (state.activeId === String(p.id) ? ' is-active' : '') + '">' +
                    '<button type="button" class="sch-toggle isEmpty" tabindex="-1"></button>' +
                    '<button type="button" class="sch-name-btn" data-open="' + esc(p.id) + '">' +
                        esc(p.name || 'নামহীন') +
                        (p.death ? '<small>' + esc(p.death) + '</small>' : '') +
                    '</button>' +
                    '<button type="button" class="sch-info" data-open="' + esc(p.id) + '" title="সংক্ষিপ্ত পরিচিতি">i</button>' +
                '</div></div>').join('')
            : '<div class="sch-loading">এই নামে কেউ নেই। অন্য বানান দিয়ে চেষ্টা করুন।</div>';
    }

    /* ── তথ্য প্যানেল ─────────────────────────────────────────── */
    function chip(person) {
        return '<button type="button" class="sch-chip" data-open="' + esc(person.id) + '">' +
            esc(person.name || 'নামহীন') + '</button>';
    }

    function renderDetail(id) {
        const p = state.byId.get(String(id));
        if (!p) return;

        state.activeId = String(p.id);

        const teachers = teacherList(p);
        const students = studentsOf(p.id);
        const srcs = Array.isArray(p.sources) ? p.sources.filter(Boolean) : [];

        els.detail.innerHTML =
            '<h2>' + esc(p.name || 'নামহীন') + '</h2>' +
            '<p class="sch-meta">' +
                (p.death ? 'মৃত্যু: ' + esc(p.death) + '<br>' : '') +
                (p.place ? 'স্থান: ' + esc(p.place) + '<br>' : '') +
                (p.field ? 'শাস্ত্র: ' + esc(p.field) : '') +
            '</p>' +
            '<p class="sch-bio">' + esc(p.bio || 'জীবনী যোগ করা হয়নি।') + '</p>' +
            '<h3>উস্তাদগণ (' + teachers.length + ')</h3>' +
            '<div class="sch-chips">' +
                (teachers.length ? teachers.map(chip).join('') : '<span class="sch-empty">তথ্য নেই</span>') +
            '</div>' +
            '<h3>ছাত্রগণ (' + students.length + ')</h3>' +
            '<div class="sch-chips">' +
                (students.length ? students.map(chip).join('') : '<span class="sch-empty">তথ্য নেই</span>') +
            '</div>' +
            '<h3>সূত্র</h3>' +
            (srcs.length
                ? '<ul class="sch-srcs">' + srcs.map(s => '<li>' + esc(s) + '</li>').join('') + '</ul>'
                : '<p class="sch-empty" style="margin-top:-6px;">সূত্র যোগ করা হয়নি।</p>') +
            '<button type="button" class="sch-focus-btn" id="schFocus" data-focus="' + esc(p.id) + '">' +
                'এই ব্যক্তিকে কেন্দ্রে আনুন</button>';

        setUrl(p.id);
        renderTree();
    }

    /* ── ঠিকানা (deep link) ───────────────────────────────────── */
    function setUrl(id) {
        try {
            const url = new URL(location.href);
            url.searchParams.set('id', id);
            history.replaceState(null, '', url);
        } catch (e) { /* পুরোনো ব্রাউজারে সমস্যা হলে চুপচাপ এড়িয়ে যাই */ }
    }

    function clearUrl() {
        try {
            const url = new URL(location.href);
            url.searchParams.delete('id');
            history.replaceState(null, '', url);
        } catch (e) { /* কিছু করার নেই */ }
    }

    function openPerson(id) {
        state.rootId = null;
        renderDetail(id);
    }

    function focusPerson(id) {
        state.rootId = String(id);
        state.expanded = new Set([String(id)]);
        state.activeId = String(id);
        clearUrl();
        setUrl(id);
        renderTree();
        renderDetail(id);
        state.rootId = null;
    }

    /* ── ইভেন্ট ───────────────────────────────────────────────── */
    function bind() {
        els.tree.addEventListener('click', e => {
            const toggle = e.target.closest('[data-toggle]');
            if (toggle && !toggle.classList.contains('isEmpty')) {
                const id = toggle.getAttribute('data-toggle');
                if (state.expanded.has(id)) state.expanded.delete(id);
                else state.expanded.add(id);
                renderTree();
                return;
            }

            const open = e.target.closest('[data-open]');
            if (open) openPerson(open.getAttribute('data-open'));
        });

        els.detail.addEventListener('click', e => {
            const open = e.target.closest('[data-open]');
            if (open) { openPerson(open.getAttribute('data-open')); return; }

            const focus = e.target.closest('[data-focus]');
            if (focus) focusPerson(focus.getAttribute('data-focus'));
        });

        els.search.addEventListener('input', () => renderSearch(els.search.value));

        els.reset.addEventListener('click', () => {
            els.search.value = '';
            state.rootId = null;
            state.activeId = null;
            state.expanded = new Set(roots().map(r => String(r.id)));
            clearUrl();
            renderTree();
            els.detail.innerHTML = '<p class="sch-empty">বাঁ দিকের তালিকা থেকে যেকোনো নামে ক্লিক করুন।</p>';
        });
    }

    /* ── ডেটা লোড ─────────────────────────────────────────────── */
    async function fetchDemo() {
        try {
            const res = await fetch(DEMO_URL, { cache: 'no-cache' });
            if (!res.ok) return [];
            const json = await res.json();
            return Array.isArray(json.people) ? json.people : [];
        } catch (e) {
            console.warn('ডেমো ডেটা পড়া যায়নি:', e);
            return [];
        }
    }

    async function fetchDb() {
        try {
            if (typeof db === 'undefined' || !db || typeof db.collection !== 'function') return [];
            const snap = await db.collection(COLLECTION).get();
            return snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
        } catch (e) {
            // নিয়ম প্রকাশ করা না হলে বা ইন্টারনেট না থাকলে ডেমো ডেটাই থাকবে
            console.warn('Firestore থেকে তথ্য আসেনি:', e && e.message);
            return [];
        }
    }

    async function start() {
        els = {
            tree: document.getElementById('schTree'),
            detail: document.getElementById('schDetail'),
            search: document.getElementById('schSearch'),
            reset: document.getElementById('schReset'),
            count: document.getElementById('schCount'),
            note: document.getElementById('schDemoNote')
        };
        if (!els.tree) return;

        bind();

        let dbList = await fetchDb();
        let list = dbList;
        if (!list.length) list = await fetchDemo();

        state.isDemo = !dbList.length;
        if (els.note) els.note.hidden = !state.isDemo;

        state.people = (list || []).filter(p => p && p.id && p.name);
        buildIndex();
        state.expanded = new Set(roots().map(r => String(r.id)));
        renderTree();

        const wanted = new URLSearchParams(location.search).get('id');
        if (wanted && state.byId.has(String(wanted))) {
            renderDetail(wanted);
            let parent = teacherList(state.byId.get(String(wanted)))[0];
            while (parent) {
                state.expanded.add(String(parent.id));
                parent = teacherList(parent)[0];
            }
            renderTree();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
