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
        view: 'list',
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
        refresh();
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

    /* ── গ্রাফ ভিউ (D3-ধাঁচের অনুভূমিক ট্রি) ─────────────────── */
    const XSTEP = 190;
    const YSTEP = 40;
    const PAD = 24;

    function refresh() {
        if (state.view === 'graph') renderGraph();
        else renderTree();
    }

    function setView(view) {
        state.view = view;
        const graph = view === 'graph';
        els.listCard.hidden = graph;
        els.graphCard.hidden = !graph;
        els.layout.classList.toggle('is-graph', graph);
        els.viewList.classList.toggle('is-on', !graph);
        els.viewGraph.classList.toggle('is-on', graph);
        refresh();
    }

    function graphRoots() {
        if (state.rootId && state.byId.has(String(state.rootId))) {
            return [state.byId.get(String(state.rootId))];
        }
        return roots();
    }

    function buildGraphNode(person, depth, seen) {
        const kids = studentsOf(person.id).filter(k => !seen.has(String(k.id)));
        const node = {
            id: String(person.id),
            person: person,
            depth: depth,
            open: state.expanded.has(String(person.id)),
            hasKids: kids.length > 0,
            children: [],
            y: 0
        };
        if (node.open && kids.length) {
            const next = new Set(seen);
            next.add(String(person.id));
            node.children = kids.map(k => buildGraphNode(k, depth + 1, next));
        }
        return node;
    }

    function assignY(node, counter) {
        if (node.children.length) {
            node.children.forEach(c => assignY(c, counter));
            node.y = (node.children[0].y + node.children[node.children.length - 1].y) / 2;
        } else {
            node.y = counter.n++;
        }
    }

    function flattenGraph(node, out) {
        out.nodes.push(node);
        node.children.forEach(c => {
            out.links.push([node, c]);
            flattenGraph(c, out);
        });
        return out;
    }

    function renderGraph() {
        if (!els.graph) return;

        if (!state.people.length) {
            els.graph.innerHTML = '<p class="sch-empty" style="padding:14px;">কোনো তথ্য নেই।</p>';
            return;
        }

        const counter = { n: 0 };
        const out = { nodes: [], links: [] };
        const tops = graphRoots().map(r => buildGraphNode(r, 0, new Set()));
        tops.forEach(n => assignY(n, counter));
        tops.forEach(n => flattenGraph(n, out));

        const maxDepth = out.nodes.reduce((m, n) => Math.max(m, n.depth), 0);
        const width = PAD * 2 + maxDepth * XSTEP + 240;
        const height = PAD * 2 + Math.max(1, counter.n) * YSTEP;
        const px = n => PAD + n.depth * XSTEP;
        const py = n => PAD + n.y * YSTEP + 14;

        const links = out.links.map(pair => {
            const s = pair[0], t = pair[1];
            const sx = px(s), sy = py(s), tx = px(t), ty = py(t);
            const mx = (sx + tx) / 2;
            return '<path class="sch-link" d="M' + sx + ',' + sy +
                ' C' + mx + ',' + sy + ' ' + mx + ',' + ty + ' ' + tx + ',' + ty + '"></path>';
        }).join('');

        const nodes = out.nodes.map(n => {
            const x = px(n), y = py(n);
            const active = state.activeId === n.id;
            const tip = esc([n.person.name, n.person.death, n.person.field].filter(Boolean).join(' · '));
            const glyph = n.hasKids ? (n.open ? '−' : '+') : '';

            return '<g class="sch-gnode' + (active ? ' is-active' : '') + '">' +
                '<circle class="sch-gdot' + (n.hasKids ? ' has-kids' : '') + (n.open ? ' is-open' : '') +
                    '" cx="' + x + '" cy="' + y + '" r="7"' +
                    (n.hasKids ? ' data-gtoggle="' + n.id + '"' : '') + '><title>' + tip + '</title></circle>' +
                (glyph ? '<text class="sch-gglyph" x="' + x + '" y="' + (y + 3.4) + '">' + glyph + '</text>' : '') +
                '<text class="sch-glabel" x="' + (x + 17) + '" y="' + (y + 4) + '" data-open="' + n.id + '">' +
                    esc(n.person.name || '') + '</text>' +
            '</g>';
        }).join('');

        els.graph.innerHTML = '<svg width="' + width + '" height="' + height +
            '" role="img" aria-label="মনীষীদের সিলসিলার গ্রাফ">' + links + nodes + '</svg>';

        const note = out.nodes.length + ' জন দেখা যাচ্ছে · বৃত্তে (+) চাপলে শাখা খুলবে, নামে চাপলে পরিচিতি';
        els.count.textContent = note;
        if (els.graphCount) els.graphCount.textContent = note;
    }

    function openPerson(id) {
        state.rootId = null;
        renderDetail(id);
    }

    function focusPerson(id) {
        state.rootId = String(id);
        state.expanded = new Set([String(id)]);
        state.activeId = String(id);
        setUrl(id);
        renderDetail(id);
        refresh();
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

        els.search.addEventListener('input', () => {
            if (state.view === 'graph') setView('list');
            renderSearch(els.search.value);
        });

        els.viewList.addEventListener('click', () => setView('list'));
        els.viewGraph.addEventListener('click', () => setView('graph'));

        if (els.graph) {
            els.graph.addEventListener('click', e => {
                const toggle = e.target.closest('[data-gtoggle]');
                if (toggle) {
                    const id = toggle.getAttribute('data-gtoggle');
                    if (state.expanded.has(id)) state.expanded.delete(id);
                    else state.expanded.add(id);
                    refresh();
                    return;
                }
                const open = e.target.closest('[data-open]');
                if (open) openPerson(open.getAttribute('data-open'));
            });
        }

        els.reset.addEventListener('click', () => {
            els.search.value = '';
            state.rootId = null;
            state.activeId = null;
            state.expanded = new Set(roots().map(r => String(r.id)));
            clearUrl();
            if (state.view !== 'list') setView('list');
            refresh();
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
            graphCount: document.getElementById('schGraphCount'),
            note: document.getElementById('schDemoNote'),
            layout: document.getElementById('schLayout'),
            listCard: document.getElementById('schListCard'),
            graphCard: document.getElementById('schGraphCard'),
            graph: document.getElementById('schGraph'),
            viewList: document.getElementById('viewList'),
            viewGraph: document.getElementById('viewGraph')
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
        refresh();

        const params = new URLSearchParams(location.search);
        if (params.get('view') === 'graph') setView('graph');

        const wanted = params.get('id');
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
