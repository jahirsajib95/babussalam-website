/* ==========================================================================
   ফাইল: fuzala/fuzala.js
   বিবরণ: ফুজালা তথ্যভান্ডারের পাঁচটি পেজের সাধারণ স্ক্রিপ্ট।
          বডির data-coll থেকে কালেকশন নেয়, তারপর Firestore থেকে সব ডেটা
          একবার পড়ে সার্চ / জেলা-থানা-শিক্ষাবর্ষ ফিল্টার / পেজিনেশন /
          প্রিন্ট / ফোনে ক্লিক করে কল চালায়।
   ========================================================================== */

(function () {
    'use strict';

    var PAGE_SIZE = 25;

    var COLL = document.body.getAttribute('data-coll') || 'fuzala';
    var TITLE = (document.querySelector('.fz-hero h1') || {}).textContent || 'তালিকা';

    var els = {
        search: document.getElementById('fzSearch'),
        dist: document.getElementById('fzDist'),
        thana: document.getElementById('fzThana'),
        session: document.getElementById('fzSession'),
        reset: document.getElementById('fzReset'),
        print: document.getElementById('fzPrintBtn'),
        count: document.getElementById('fzCount'),
        body: document.getElementById('fzBody'),
        pager: document.getElementById('fzPager'),
        card: document.getElementById('fzCard'),
        msg: document.getElementById('fzMsg'),
        printArea: document.getElementById('fzPrint')
    };

    var state = { all: [], rows: [], page: 1, q: '', dist: '', thana: '', session: '' };

    /* ---------------- ছোট হেল্পার ---------------- */

    // সার্চের জন্য লেখা সরল করা: ি/ী, ু/ূ, ড়/ড, ঢ়/ঢ, য়/য এক করে, জোড়াক্ষর চিহ্ন বাদ
    function nz(s) {
        return String(s == null ? '' : s)
            .toLowerCase()
            .replace(/[\u200b-\u200d\ufeff]/g, '')
            .replace(/[০-৯]/g, function (d) { return String('০১২৩৪৫৬৭৮৯'.indexOf(d)); })
            .replace(/ী/g, 'ি').replace(/ূ/g, 'ু')
            .replace(/ড়/g, 'ড').replace(/ঢ়/g, 'ঢ').replace(/য়/g, 'য')
            .replace(/ঁ/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function telHref(phone) { return 'tel:' + String(phone || '').replace(/[^\d+]/g, ''); }

    function fmtPhone(phone) {
        var d = String(phone || '').replace(/\D/g, '');
        if (d.length === 11) return toBengaliNumber(d.slice(0, 5) + '-' + d.slice(5));
        return d ? toBengaliNumber(d) : '';
    }

    function sortBn(a, b) {
        return String(a || '').localeCompare(String(b || ''), 'bn');
    }

    function digitsOf(s) {
        return String(s || '').replace(/[০-৯]/g, function (d) { return String('০১২৩৪৫৬৭৮৯'.indexOf(d)); });
    }

    /* ---------------- ডেটা ---------------- */

    /* ---------------- ডেটা ফাইল ---------------- */
    // পাবলিক পেজ Firestore থেকে পড়ে না, সাইটের নিজের JSON ফাইল পড়ে।
    // কারণ: পুরো তালিকা (হাজারো ডকুমেন্ট) প্রতি ভিজিটে পড়লে ফায়ারবেসের
    // দৈনিক পড়ার কোটা শেষ হয়ে যায়, তখন পেজে কিছুই আসে না।
    // ডেটা বদলালে scripts/fuzala_export.py চালিয়ে ফাইল নতুন করতে হবে।

    function loadData() {
        return fetch('data/' + COLL + '.json', { cache: 'no-store' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        });
    }

    /* ---------------- ডেটা ---------------- */

    function load() {
        loadData().then(function (list) {
            state.all = list.map(function (v) {
                return {
                    name: v.name || '',
                    father: v.father || '',
                    phone: v.phone || '',
                    session: v.session || '',
                    grade: v.grade || '',
                    district: v.district || '',
                    thana: v.thana || '',
                    union: v.union || '',
                    village: v.village || '',
                    hay: nz([v.name, v.father, v.phone, v.village, v.union, v.thana, v.district,
                             v.session, v.grade].join(' ')),
                    phoneDigits: digitsOf(v.phone)
                };
            });
            buildFilters();
            apply();
        }).catch(function (e) {
            console.error(e);
            showMsg(e && e.code === 'permission-denied'
                ? 'তালিকা দেখার অনুমতি এখনো দেওয়া হয়নি। কর্মকর্তার সাথে যোগাযোগ করুন।'
                : 'তথ্য আনতে সমস্যা হয়েছে। ইন্টারনেট দেখে আবার চেষ্টা করুন।');
        });
    }

    function uniqSorted(rows, key) {
        var set = {};
        rows.forEach(function (r) { if (r[key]) set[r[key]] = 1; });
        return Object.keys(set).sort(key === 'session' ? function (a, b) {
            return digitsOf(b).localeCompare(digitsOf(a));
        } : sortBn);
    }

    function fillSelect(sel, list, allLabel) {
        var keep = sel.value;
        sel.innerHTML = '<option value="">' + allLabel + '</option>' +
            list.map(function (v) {
                return '<option value="' + esc(v) + '">' + esc(v) + '</option>';
            }).join('');
        if (list.indexOf(keep) !== -1) sel.value = keep;
    }

    function buildFilters() {
        fillSelect(els.dist, uniqSorted(state.all, 'district'), 'সব জেলা');
        fillSelect(els.session, uniqSorted(state.all, 'session'), 'সব শিক্ষাবর্ষ');
        fillThanas('');
    }

    function fillThanas(district) {
        var rows = district ? state.all.filter(function (r) { return r.district === district; }) : state.all;
        fillSelect(els.thana, uniqSorted(rows, 'thana'), district ? 'সব থানা' : 'সব থানা');
    }

    /* ---------------- ফিল্টার ও রেন্ডার ---------------- */

    function apply(resetPage) {
        if (resetPage !== false) state.page = 1;

        var q = nz(els.search.value);
        var tokens = q ? q.split(' ') : [];
        var dist = els.dist.value, thana = els.thana.value, session = els.session.value;

        state.q = q;
        state.dist = dist;
        state.thana = thana;
        state.session = session;

        state.rows = state.all.filter(function (r) {
            if (dist && r.district !== dist) return false;
            if (thana && r.thana !== thana) return false;
            if (session && r.session !== session) return false;
            for (var i = 0; i < tokens.length; i++) {
                if (r.hay.indexOf(tokens[i]) === -1 && r.phoneDigits.indexOf(tokens[i]) === -1) return false;
            }
            return true;
        });

        state.rows.sort(function (a, b) { return sortBn(a.name, b.name); });
        render();
    }

    function addressOf(r) {
        return [r.village, r.union, r.thana, r.district].filter(Boolean).join(', ');
    }

    function render() {
        var total = state.rows.length;
        var pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        if (state.page > pages) state.page = pages;
        var start = (state.page - 1) * PAGE_SIZE;
        var pageRows = state.rows.slice(start, start + PAGE_SIZE);

        els.msg.style.display = 'none';
        els.card.style.display = '';

        els.count.innerHTML = total
            ? 'মোট <b>' + toBengaliNumber(total) + '</b>টি — এখন দেখানো হচ্ছে ' +
              toBengaliNumber(start + 1) + '–' + toBengaliNumber(start + pageRows.length)
            : 'কোনো তথ্য মেলেনি';

        if (!total) {
            els.body.innerHTML = '';
            els.pager.innerHTML = '';
            els.msg.style.display = '';
            els.msg.innerHTML = 'এই সার্চ বা ফিল্টারে কোনো তথ্য পাওয়া যায়নি। <br>শব্দ বা ফিল্টার বদলে আবার চেষ্টা করুন।';
            return;
        }

        els.body.innerHTML = pageRows.map(function (r) {
            return '<tr>' +
                '<td data-label="নাম"><div class="fz-name">' + esc(r.name) + '</div>' +
                    (r.father ? '<div class="fz-num">পিতা: ' + esc(r.father) + '</div>' : '') + '</td>' +
                '<td data-label="ফোন">' + (r.phone
                    ? '<a class="fz-tel" href="' + telHref(r.phone) + '">' + fmtPhone(r.phone) + '</a>'
                    : '<span class="fz-empty">—</span>') + '</td>' +
                '<td data-label="শিক্ষাবর্ষ">' + (r.session ? esc(r.session) : '<span class="fz-empty">—</span>') + '</td>' +
                '<td data-label="দাওরা/ইফতা">' + (r.grade ? esc(r.grade) : '<span class="fz-empty">—</span>') + '</td>' +
                '<td class="fz-addr" data-label="ঠিকানা">' + (addressOf(r) ? esc(addressOf(r)) : '<span class="fz-empty">—</span>') + '</td>' +
                '</tr>';
        }).join('');

        renderPager(pages);
    }

    function renderPager(pages) {
        if (pages <= 1) { els.pager.innerHTML = ''; return; }

        var p = state.page, out = [];
        function btn(n, label, on) {
            return '<button type="button" data-p="' + n + '"' + (on ? ' class="is-on"' : '') + '>' +
                (label || toBengaliNumber(n)) + '</button>';
        }

        out.push('<button type="button" data-p="' + (p - 1) + '"' + (p === 1 ? ' disabled' : '') + '>« আগের</button>');

        var list = [];
        for (var i = 1; i <= pages; i++) {
            if (i === 1 || i === pages || Math.abs(i - p) <= 1) list.push(i);
        }
        var prev = 0;
        list.forEach(function (n) {
            if (prev && n - prev > 1) out.push('<span class="fz-dots">…</span>');
            out.push(btn(n, '', n === p));
            prev = n;
        });

        out.push('<button type="button" data-p="' + (p + 1) + '"' + (p === pages ? ' disabled' : '') + '>পরের »</button>');
        els.pager.innerHTML = out.join('');
    }

    function showMsg(text) {
        if (!els.msg) return;
        els.msg.style.display = '';
        els.msg.innerHTML = text;
        els.card.style.display = 'none';
        els.pager.innerHTML = '';
        els.count.textContent = '';
    }

    /* ---------------- প্রিন্ট ---------------- */

    function printList() {
        if (!state.rows.length) { alert('প্রিন্ট করার মতো কোনো তথ্য নেই।'); return; }

        var parts = [];
        if (state.q) parts.push('সার্চ: ' + els.search.value.trim());
        if (state.dist) parts.push('জেলা: ' + state.dist);
        if (state.thana) parts.push('থানা: ' + state.thana);
        if (state.session) parts.push('শিক্ষাবর্ষ: ' + state.session);

        var head = '<div class="fz-print-head"><h2>' + esc(TITLE.trim()) + '</h2>' +
            '<p>জামিয়া বাবুস সালাম — মোট ' + toBengaliNumber(state.rows.length) + 'টি' +
            (parts.length ? ' | ' + esc(parts.join(' | ')) : '') +
            ' | প্রিন্টের তারিখ: ' + toBengaliNumber(new Date().toLocaleDateString('en-GB')) + '</p></div>';

        var rows = state.rows.map(function (r, i) {
            return '<tr><td>' + toBengaliNumber(i + 1) + '</td><td>' + esc(r.name) + '</td>' +
                '<td>' + esc(r.father) + '</td><td>' + esc(r.phone) + '</td>' +
                '<td>' + esc(r.session) + '</td><td>' + esc(r.grade) + '</td>' +
                '<td>' + esc(addressOf(r)) + '</td></tr>';
        }).join('');

        els.printArea.innerHTML = head +
            '<table><thead><tr><th>ক্রম</th><th>নাম</th><th>পিতা</th><th>ফোন</th>' +
            '<th>শিক্ষাবর্ষ</th><th>দাওরা/ইফতা</th><th>ঠিকানা</th></tr></thead><tbody>' +
            rows + '</tbody></table>';

        window.print();
    }

    /* ---------------- ইভেন্ট ---------------- */

    var searchTimer = null;
    els.search.addEventListener('input', function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { apply(); }, 180);
    });

    els.dist.addEventListener('change', function () {
        fillThanas(els.dist.value);
        els.thana.value = '';
        apply();
    });

    els.thana.addEventListener('change', function () { apply(); });
    els.session.addEventListener('change', function () { apply(); });

    els.reset.addEventListener('click', function () {
        els.search.value = '';
        els.dist.value = '';
        els.session.value = '';
        fillThanas('');
        els.thana.value = '';
        apply();
        els.search.focus();
    });

    els.print.addEventListener('click', printList);

    els.pager.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-p]');
        if (!b || b.disabled) return;
        state.page = Number(b.getAttribute('data-p'));
        render();
        var top = els.card.getBoundingClientRect().top + window.pageYOffset - 90;
        window.scrollTo({ top: top, behavior: 'smooth' });
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
    else load();
})();
