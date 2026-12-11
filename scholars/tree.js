/* ==========================================================================
   ফাইল লোকেশন: scholars/tree.js
   বিবরণ: মনীষীদের সিলসিলা — গ্রাফ (ডিফল্ট) ও তালিকা ভিউ, অ্যানিমেশন,
          নামে ক্লিক করলে ডায়ালগ বক্সে পরিচিতি।
   ডেটা: Firestore 'scholars' কালেকশন। খালি থাকলে demo-data.json দেখায়।
   ========================================================================== */

(function () {
    'use strict';

    const COLLECTION = 'scholars';
    const DEMO_URL = 'demo-data.json';
    const NS = 'http://www.w3.org/2000/svg';

    // গ্রাফের মাপ
    const XSTEP = 186;
    const YSTEP = 42;
    const LABEL_MAX = 19;      // প্রতি লাইনে সর্বোচ্চ অক্ষর
    const LABEL_LINES = 2;     // নাম সর্বোচ্চ দুই লাইনে
    const PAD = 26;
    const DUR = 460;           // অ্যানিমেশনের সময় (মিলিসেকেন্ড)

    const state = {
        people: [],
        byId: new Map(),
        childrenOf: new Map(),
        expanded: new Set(),
        rootId: null,
        activeId: null,
        view: 'graph',         // ডিফল্ট: গ্রাফ
        isDemo: true
    };

    let els = {};

    /* ── গ্রাফের অবস্থা ── */
    const pos = new Map();          // id -> { x, y } (বর্তমান অবস্থান)
    const nodeEls = new Map();      // id -> <g>
    const linkEls = new Map();      // "a>b" -> <path>
    let svgParts = null;            // { svg, gLinks, gNodes }
    let rafId = null;
    let finalizeTimer = null;
    let liveLinks = new Set();       // এখন যে লিংকগুলো দেখা যাচ্ছে

    /* ── লম্বা নাম ভেঙে দুই লাইনে ── */
    function nameLines(name) {
        const words = String(name || '').trim().split(/\s+/).filter(Boolean);
        const lines = [];
        let cur = '';
        words.forEach(w => {
            let word = w;
            while (word.length > LABEL_MAX) {           // একক বড় শব্দও ভাগ হবে
                if (cur) { lines.push(cur); cur = ''; }
                lines.push(word.slice(0, LABEL_MAX));
                word = word.slice(LABEL_MAX);
            }
            if (!cur) cur = word;
            else if ((cur + ' ' + word).length <= LABEL_MAX) cur += ' ' + word;
            else { lines.push(cur); cur = word; }
        });
        if (cur) lines.push(cur);
        if (lines.length > LABEL_LINES) {
            const rest = lines.slice(LABEL_LINES - 1).join(' ');
            lines.length = LABEL_LINES - 1;
            lines.push(rest.slice(0, LABEL_MAX - 1).trimEnd() + '…');
        }
        return lines.length ? lines : [''];
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    /* ── সূচি ─────────────────────────────────────────────────── */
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

    function graphRoots() {
        if (state.rootId && state.byId.has(String(state.rootId))) {
            return [state.byId.get(String(state.rootId))];
        }
        return roots();
    }

    /* ── তালিকা ভিউ ───────────────────────────────────────────── */
    function nodeHtml(person, seen, used) {
        const kids = studentsOf(person.id).filter(k => {
            const kid = String(k.id);
            return !seen.has(kid) && !used.has(kid);
        });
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
                    kids.filter(k => {
                        const kid = String(k.id);
                        if (used.has(kid)) return false;
                        used.add(kid);
                        return true;
                    }).map(k => nodeHtml(k, new Set([...seen, String(person.id)]), used)).join('') +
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
            els.tree.innerHTML = nodeHtml(root, new Set(), new Set([String(root.id)]));
            els.count.textContent = 'কেন্দ্রে: ' + (root.name || '') + ' — “সব শাখা” চাপলে পুরো তালিকা ফিরে আসবে।';
            return;
        }

        const list = roots();
        const used = new Set();
        els.tree.innerHTML = list.map(r => {
            used.add(String(r.id));
            return nodeHtml(r, new Set(), used);
        }).join('');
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

    /* ── গ্রাফের গণনা ─────────────────────────────────────────── */
    function buildGraphNode(person, depth, seen, used) {
        const kids = studentsOf(person.id).filter(k => {
            const kid = String(k.id);
            return !seen.has(kid) && !used.has(kid);
        });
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
            kids.forEach(k => {
                const kid = String(k.id);
                if (used.has(kid)) return;      // অন্য শাখায় ইতিমধ্যে এসেছে
                used.add(kid);
                node.children.push(buildGraphNode(k, depth + 1, next, used));
            });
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
            out.links.push([node.id, c.id]);
            flattenGraph(c, out);
        });
        return out;
    }

    function ensureSvg(width, height) {
        if (!svgParts) {
            const svg = document.createElementNS(NS, 'svg');
            svg.setAttribute('role', 'img');
            svg.setAttribute('aria-label', 'মনীষীদের সিলসিলার গ্রাফ');
            const gLinks = document.createElementNS(NS, 'g');
            const gNodes = document.createElementNS(NS, 'g');
            svg.appendChild(gLinks);
            svg.appendChild(gNodes);
            els.graph.innerHTML = '';
            els.graph.appendChild(svg);
            svgParts = { svg: svg, gLinks: gLinks, gNodes: gNodes };
        }
        svgParts.svg.setAttribute('width', String(width));
        svgParts.svg.setAttribute('height', String(height));
    }

    function createNodeEl(node, at) {
        const g = document.createElementNS(NS, 'g');
        g.setAttribute('class', 'sch-gnode' + (node.hasKids ? ' has-kids' : ''));
        g.setAttribute('transform', 'translate(' + at.x + ',' + at.y + ')');
        g.style.opacity = '0';

        const circle = document.createElementNS(NS, 'circle');
        circle.setAttribute('class', 'sch-gdot' + (node.hasKids ? ' has-kids' : '') + (node.open ? ' is-open' : ''));
        circle.setAttribute('cx', '0');
        circle.setAttribute('cy', '0');
        circle.setAttribute('r', '7');
        if (node.hasKids) circle.setAttribute('data-gtoggle', node.id);

        const title = document.createElementNS(NS, 'title');
        title.textContent = [node.person.name, node.person.death, node.person.field].filter(Boolean).join(' · ');
        circle.appendChild(title);

        const glyph = document.createElementNS(NS, 'text');
        glyph.setAttribute('class', 'sch-gglyph');
        glyph.setAttribute('x', '0');
        glyph.setAttribute('y', '3.4');
        glyph.textContent = node.hasKids ? (node.open ? '−' : '+') : '';

        const label = document.createElementNS(NS, 'text');
        label.setAttribute('class', 'sch-glabel');
        label.setAttribute('x', '17');
        label.setAttribute('y', '4');
        label.setAttribute('data-open', node.id);
        const lines = nameLines(node.person.name);
        lines.forEach((line, i) => {
            const tspan = document.createElementNS(NS, 'tspan');
            tspan.setAttribute('x', '17');
            tspan.setAttribute('dy', i === 0 ? String(4 - (lines.length - 1) * 7) : '15');
            tspan.textContent = line;
            label.appendChild(tspan);
        });
        const fullName = document.createElementNS(NS, 'title');
        fullName.textContent = node.person.name || '';
        label.appendChild(fullName);

        g.appendChild(circle);
        g.appendChild(glyph);
        g.appendChild(label);
        svgParts.gNodes.appendChild(g);
        nodeEls.set(node.id, g);
        return g;
    }

    function updateNodeEl(node) {
        const g = nodeEls.get(node.id);
        if (!g) return;
        g.classList.toggle('is-active', state.activeId === node.id);
        const circle = g.querySelector('circle');
        const glyph = g.querySelector('.sch-gglyph');
        if (circle) {
            circle.classList.toggle('is-open', node.open);
            circle.classList.toggle('has-kids', node.hasKids);
            if (node.hasKids) circle.setAttribute('data-gtoggle', node.id);
            else circle.removeAttribute('data-gtoggle');
            const title = circle.querySelector('title');
            if (title) title.textContent = [node.person.name, node.person.death, node.person.field].filter(Boolean).join(' · ');
        }
        if (glyph) glyph.textContent = node.hasKids ? (node.open ? '−' : '+') : '';
    }

    function renderGraph() {
        if (!els.graph) return;

        if (!state.people.length) {
            els.graph.innerHTML = '<p class="sch-empty" style="padding:14px;">কোনো তথ্য নেই।</p>';
            return;
        }

        const counter = { n: 0 };
        const used = new Set();          // এক জন গ্রাফে একবারই দেখাবো
        const tops = graphRoots().map(r => {
            used.add(String(r.id));
            return buildGraphNode(r, 0, new Set(), used);
        });
        tops.forEach(t => assignY(t, counter));

        const out = { nodes: [], links: [] };
        tops.forEach(t => flattenGraph(t, out));

        const maxDepth = out.nodes.reduce((m, n) => Math.max(m, n.depth), 0);
        const width = PAD * 2 + maxDepth * XSTEP + 260;
        const height = PAD * 2 + Math.max(1, counter.n) * YSTEP;
        ensureSvg(width, height);

        const targets = new Map();
        out.nodes.forEach(n => targets.set(n.id, {
            x: PAD + n.depth * XSTEP,
            y: PAD + n.y * YSTEP + 14
        }));

        const parentOf = new Map();
        out.links.forEach(pair => parentOf.set(pair[1], pair[0]));

        // নতুন নোড: বাবার বর্তমান জায়গা থেকে শুরু করে বেড়ে উঠবে
        const fresh = new Set();
        out.nodes.forEach(n => {
            if (nodeEls.has(n.id)) {
                updateNodeEl(n);
                return;
            }
            const parentPos = parentOf.has(n.id) ? pos.get(parentOf.get(n.id)) : null;
            const start = parentPos || targets.get(n.id);
            pos.set(n.id, { x: start.x, y: start.y });
            createNodeEl(n, start);
            fresh.add(n.id);
        });

        // লিংকের পথ
        const wanted = new Set();
        out.links.forEach(pair => {
            const key = pair[0] + '>' + pair[1];
            wanted.add(key);
            if (linkEls.has(key)) return;
            const path = document.createElementNS(NS, 'path');
            path.setAttribute('class', 'sch-link');
            path.setAttribute('d', '');
            svgParts.gLinks.appendChild(path);
            linkEls.set(key, path);
        });

        liveLinks = wanted;
        animateGraph(out, targets, fresh);

        const note = out.nodes.length + ' জন দেখা যাচ্ছে · বৃত্তে (+) চাপলে শাখা খুলবে, নামে চাপলে পরিচিতি';
        if (els.count) els.count.textContent = note;
        if (els.graphCount) els.graphCount.textContent = note;
    }

    function linkPath(a, b) {
        const sx = a.x, sy = a.y, tx = b.x, ty = b.y;
        const mx = (sx + tx) / 2;
        return 'M' + sx.toFixed(1) + ',' + sy.toFixed(1) +
            ' C' + mx.toFixed(1) + ',' + sy.toFixed(1) +
            ' ' + mx.toFixed(1) + ',' + ty.toFixed(1) +
            ' ' + tx.toFixed(1) + ',' + ty.toFixed(1);
    }

    function animateGraph(out, targets, fresh) {
        if (rafId) cancelAnimationFrame(rafId);
        if (finalizeTimer) clearTimeout(finalizeTimer);

        const from = new Map();
        nodeEls.forEach((el, id) => {
            const p = pos.get(id) || { x: 0, y: 0 };
            from.set(id, { x: p.x, y: p.y });
        });

        const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const span = reduce ? 1 : DUR;
        const start = performance.now();
        let stopped = false;

        function applyAt(e) {
            nodeEls.forEach((el, id) => {
                const to = targets.get(id);
                if (!to) return;
                const f = from.get(id) || to;
                const x = f.x + (to.x - f.x) * e;
                const y = f.y + (to.y - f.y) * e;
                pos.set(id, { x: x, y: y });
                el.setAttribute('transform', 'translate(' + x.toFixed(2) + ',' + y.toFixed(2) + ')');
                el.style.opacity = fresh.has(id) ? String(e) : '1';
            });

            out.links.forEach(pair => {
                const path = linkEls.get(pair[0] + '>' + pair[1]);
                if (!path) return;
                const a = pos.get(pair[0]);
                const b = pos.get(pair[1]);
                if (a && b) path.setAttribute('d', linkPath(a, b));
            });
        }

        function finish() {
            if (stopped) return;
            stopped = true;
            if (rafId) cancelAnimationFrame(rafId);
            rafId = null;
            clearTimeout(finalizeTimer);
            applyAt(1);
            cleanup(targets);
        }

        function frame(now) {
            const t = Math.min(1, (now - start) / span);
            applyAt(1 - Math.pow(1 - t, 3));
            if (t < 1) rafId = requestAnimationFrame(frame);
            else finish();
        }

        // ট্যাব পিছনে থাকলে rAF থেমে থাকে — তাই একটা নিরাপত্তা টাইমারও রাখি
        finalizeTimer = setTimeout(finish, span + 350);
        rafId = requestAnimationFrame(frame);
    }

    // বন্ধ হওয়া শাখার নোড ও লিংক সরানো
    function cleanup(targets) {
        linkEls.forEach((path, key) => {
            if (liveLinks.has(key)) return;
            path.remove();
            linkEls.delete(key);
        });

        const dead = [];
        nodeEls.forEach((el, id) => {
            if (!targets.has(id)) dead.push(id);
            else {
                const p = pos.get(id);
                if (p) el.setAttribute('transform', 'translate(' + p.x.toFixed(2) + ',' + p.y.toFixed(2) + ')');
            }
        });

        dead.forEach(id => {
            const el = nodeEls.get(id);
            el.style.transition = 'opacity .18s ease';
            el.style.opacity = '0';
            setTimeout(() => { el.remove(); }, 200);
            nodeEls.delete(id);
            pos.delete(id);
        });
    }

    /* ── ডায়ালগ বক্স ──────────────────────────────────────────── */
    function chip(person) {
        return '<button type="button" class="sch-chip" data-open="' + esc(person.id) + '">' +
            esc(person.name || 'নামহীন') + '</button>';
    }

    function openModal(id) {
        const p = state.byId.get(String(id));
        if (!p || !els.modal) return;

        state.activeId = String(p.id);

        // নামে চাপলে তার ছাত্ররাও খুলে যায়
        if (studentsOf(p.id).length) state.expanded.add(String(p.id));

        const teachers = teacherList(p);
        const students = studentsOf(p.id);
        const srcs = Array.isArray(p.sources) ? p.sources.filter(Boolean) : [];

        els.modalBody.innerHTML =
            '<h2 id="schModalTitle">' + esc(p.name || 'নামহীন') + '</h2>' +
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
            (p.note ? '<p class="sch-note-inline">📜 ' + esc(p.note) + '</p>' : '') +
            '<h3>সূত্র</h3>' +
            (srcs.length
                ? '<ul class="sch-srcs">' + srcs.map(s => '<li>' + esc(s) + '</li>').join('') + '</ul>'
                : '<p class="sch-empty" style="margin-top:-6px;">সূত্র যোগ করা হয়নি।</p>') +
            '<button type="button" class="sch-focus-btn" data-silsila="' + esc(p.id) + '">' +
                'এই লোকের সিলসিলা দেখুন</button>';

        els.modal.hidden = false;
        void els.modal.offsetWidth;   // আগের স্টাইল বাতিল করে ট্রানজিশন চালু করি
        els.modal.classList.add('is-open');
        document.body.style.overflow = 'hidden';

        setUrl(p.id);
        refresh();   // নাম খুললে তার ছাত্ররাও গ্রাফে যোগ হয়
    }

    function closeModal() {
        if (!els.modal || els.modal.hidden) return;
        els.modal.classList.remove('is-open');
        document.body.style.overflow = '';
        setTimeout(() => { els.modal.hidden = true; }, 220);
    }

    /* ── ঠিকানা (deep link) ───────────────────────────────────── */
    function setUrl(id) {
        try {
            const url = new URL(location.href);
            url.searchParams.set('id', id);
            history.replaceState(null, '', url);
        } catch (e) { /* পুরোনো ব্রাউজারে সমস্যা হলে এড়িয়ে যাই */ }
    }

    function clearUrl() {
        try {
            const url = new URL(location.href);
            url.searchParams.delete('id');
            history.replaceState(null, '', url);
        } catch (e) { /* কিছু করার নেই */ }
    }

    // উপরের শিকড় থেকে শুরু করে এই ব্যক্তি, তাঁর সব উস্তাদ ও সব ছাত্র একসাথে দেখাই
    function showSilsila(id) {
        const person = state.byId.get(String(id));
        if (!person) return;

        // সবার উপরের শিকড় খুঁজি (প্রথম উস্তাদের পথ ধরে, চক্র এড়িয়ে)
        let top = person;
        const seenUp = new Set();
        for (let guard = 0; guard < 300; guard++) {
            const next = teacherList(top).find(t => !seenUp.has(String(t.id)));
            if (!next) break;
            seenUp.add(String(top.id));
            top = next;
        }

        // শিকড় → এই ব্যক্তি পর্যন্ত সবাইকে খুলি
        const openIds = new Set();
        let cur = person;
        for (let guard = 0; guard < 300 && cur; guard++) {
            openIds.add(String(cur.id));
            cur = teacherList(cur)[0];
        }

        // এই ব্যক্তির নিচের সব ছাত্রও খুলি
        (function walk(p, seen) {
            studentsOf(p.id).forEach(k => {
                const kid = String(k.id);
                if (seen.has(kid)) return;
                seen.add(kid);
                openIds.add(kid);
                walk(k, seen);
            });
        })(person, new Set([String(person.id)]));

        state.rootId = String(top.id);
        state.expanded = openIds;
        state.activeId = String(person.id);
        setUrl(person.id);
        closeModal();
        if (state.view !== 'graph') setView('graph');
        else refresh();
        if (els.graphCard) {
            els.graphCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }

        // গ্রাফটা বড় — এই ব্যক্তিকে মাঝখানে এনে দেখাই
        const centerOn = () => {
            const at = pos.get(String(person.id));
            if (!els.graph || !at) return;
            els.graph.scrollLeft = Math.max(0, at.x - els.graph.clientWidth / 2);
            els.graph.scrollTop = Math.max(0, at.y - els.graph.clientHeight / 2);
        };
        setTimeout(centerOn, DUR + 120);
    }

    // “সব সিলসিলা”: শিকড় থেকে নিচ পর্যন্ত সব শাখা খুলে দিই
    function resetTree() {
        state.rootId = null;
        state.activeId = null;
        state.expanded = new Set(state.people.map(p => String(p.id)));
        clearUrl();
        refresh();
    }

    /* ── ভিউ বদল ──────────────────────────────────────────────── */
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
            if (open) openModal(open.getAttribute('data-open'));
        });

        if (els.graph) {
            els.graph.addEventListener('click', e => {
                const toggle = e.target.closest('[data-gtoggle]');
                if (toggle) {
                    const id = toggle.getAttribute('data-gtoggle');
                    if (state.expanded.has(id)) state.expanded.delete(id);
                    else state.expanded.add(id);
                    renderGraph();
                    return;
                }
                const open = e.target.closest('[data-open]');
                if (open) openModal(open.getAttribute('data-open'));
            });
        }

        if (els.modal) {
            els.modal.addEventListener('click', e => {
                if (e.target.closest('[data-close]')) { closeModal(); return; }
                const open = e.target.closest('[data-open]');
                if (open && els.modalBody.contains(open)) {
                    openModal(open.getAttribute('data-open'));
                    return;
                }
                const silsila = e.target.closest('[data-silsila]');
                if (silsila) showSilsila(silsila.getAttribute('data-silsila'));
            });
        }

        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') closeModal();
        });

        els.search.addEventListener('input', () => {
            if (state.view === 'graph') setView('list');
            renderSearch(els.search.value);
        });

        els.viewList.addEventListener('click', () => setView('list'));
        els.viewGraph.addEventListener('click', () => setView('graph'));
        els.reset.addEventListener('click', resetTree);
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
            console.warn('Firestore থেকে তথ্য আসেনি:', e && e.message);
            return [];
        }
    }

    async function start() {
        els = {
            tree: document.getElementById('schTree'),
            search: document.getElementById('schSearch'),
            reset: document.getElementById('schReset'),
            count: document.getElementById('schCount'),
            note: document.getElementById('schDemoNote'),
            layout: document.getElementById('schLayout'),
            listCard: document.getElementById('schListCard'),
            graphCard: document.getElementById('schGraphCard'),
            graph: document.getElementById('schGraph'),
            graphCount: document.getElementById('schGraphCount'),
            viewList: document.getElementById('viewList'),
            viewGraph: document.getElementById('viewGraph'),
            modal: document.getElementById('schModal'),
            modalBody: document.getElementById('schModalBody')
        };
        if (!els.tree || !els.graph) return;

        bind();

        const dbList = await fetchDb();
        let list = dbList;
        if (!list.length) list = await fetchDemo();

        state.isDemo = !dbList.length;
        if (els.note) els.note.hidden = !state.isDemo;

        state.people = (list || []).filter(p => p && p.id && p.name);
        buildIndex();
        // শুরুতে শুধু মুল শিকড়টি দেখা যাবে; নামে বা বৃত্তে চাপলে একটি একটি করে শাখা বাড়বে।
        const rootList = roots();
        state.expanded = new Set(rootList.length === 1 ? [] : rootList.map(r => String(r.id)));

        const params = new URLSearchParams(location.search);
        if (params.get('view') === 'list') state.view = 'list';

        setView(state.view);

        const wanted = params.get('id');
        if (wanted && state.byId.has(String(wanted))) {
            let parent = teacherList(state.byId.get(String(wanted)))[0];
            while (parent) {
                state.expanded.add(String(parent.id));
                parent = teacherList(parent)[0];
            }
            renderGraph();
            openModal(wanted);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
