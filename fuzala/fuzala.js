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
    var IS_MADRASA = COLL === 'madrasa';

    // সংশোধনের আবেদনে কোন কোন ঘর বদলানো যাবে
    var FIX_FIELDS = IS_MADRASA
        ? [['name', 'নাম'], ['father', 'পিতা'], ['phone', 'ফোন'],
           ['muhatamim', 'মুহাতামিম'], ['students', 'ছাত্র সংখ্যা'],
           ['district', 'জেলা'], ['thana', 'থানা'], ['union', 'ইউনিয়ন'], ['village', 'গ্রাম']]
        : [['name', 'নাম'], ['father', 'পিতা'], ['phone', 'ফোন'],
           ['session', 'শিক্ষাবর্ষ'], ['grade', 'দাওরা / ইফতা'],
           ['district', 'জেলা'], ['thana', 'থানা'], ['union', 'ইউনিয়ন'], ['village', 'গ্রাম']];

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

    // ইফতা ফুজালা আগে, দাওরায়ে হাদিসেরা পরে, তারপর বাকিরা
    function gradeRank(g) {
        var s = nz(g);
        if (s.indexOf('ইফতা') !== -1) return 0;
        if (s.indexOf('দাওরা') !== -1) return 1;
        return 2;
    }

    // ছাত্র সংখ্যার ইংরেজি অঙ্ককেও বাংলায় দেখাই
    function bengaliNum(s) {
        var t = String(s == null ? '' : s).trim();
        if (!t) return '';
        return /^\d+$/.test(t) ? toBengaliNumber(t) : t;
    }

    // এক জনের একাধিক নম্বর কমা দিয়ে লেখা থাকে — আলাদা করি
    function phoneList(p) {
        return String(p || '').split(/[,;/]+/)
            .map(function (s) { return s.trim(); })
            .filter(Boolean);
    }

    function phoneCell(p) {
        var list = phoneList(p);
        if (!list.length) return '<span class="fz-empty">—</span>';
        return '<div class="fz-tels">' + list.map(function (x) {
            return '<a class="fz-tel" href="' + telHref(x) + '">' + fmtPhone(x) + '</a>';
        }).join('') + '</div>';
    }

    /* ---------------- ডেটা ---------------- */

    /* ---------------- ডেটা ফাইল ---------------- */
    // পুরো তালিকা প্রতি ভিজিটে ফায়ারবেস থেকে এক এক করে পড়লে দৈনিক পড়ার
    // কোটা শেষ হয়ে যায়। তাই অ্যাডমিন প্যানেল পুরো তালিকাটি এক ডকুমেন্টে
    // (fuzala_public/<তালিকা>) লিখে রাখে — এখানে শুধু সেই এক ডকুমেন্ট পড়া
    // হয় (একটি পড়া)। অ্যাডমিন প্যানেলে কিছু বদলালেই ওই ডকুমেন্ট নতুন
    // করে লেখা হয়, তাই পরিবর্তন সঙ্গে সঙ্গে দেখা যায়।
    // ডকুমেন্ট না পাওয়া গেলে সাইটের নিজের data/<তালিকা>.json পড়া হয়।

    var FS_PROJECT = 'babussalam-accounts';
    var FS_KEY = 'AIzaSyBU3qlE4NbLWaTdCdF9jmIRzxPnn3rWCI8';
    var SNAP_URL = 'https://firestore.googleapis.com/v1/projects/' + FS_PROJECT +
        '/databases/(default)/documents/fuzala_public/' + COLL +
        '?key=' + encodeURIComponent(FS_KEY);

    function withTimeout(p, ms) {
        return Promise.race([p, new Promise(function (_, reject) {
            setTimeout(function () { reject(new Error('timeout')); }, ms);
        })]);
    }

    function loadStatic() {
        return fetch('data/' + COLL + '.json', { cache: 'no-store' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        });
    }

    function loadSnapshot() {
        return fetch(SNAP_URL, { cache: 'no-store' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        }).then(function (j) {
            var s = j && j.fields && j.fields.json && j.fields.json.stringValue;
            if (!s) throw new Error('no snapshot');
            var list = JSON.parse(s);
            if (!Array.isArray(list) || !list.length) throw new Error('empty snapshot');
            return list;
        });
    }

    function loadData() {
        return withTimeout(loadSnapshot(), 7000).catch(function (e) {
            console.warn('পাবলিক তালিকা ডকুমেন্ট পাওয়া গেল না, ফাইল থেকে পড়া হচ্ছে।', e);
            return loadStatic();
        });
    }

    /* ---------------- ডেটা ---------------- */

    function load() {
        loadData().then(function (list) {
            if (!Array.isArray(list)) throw new Error('bad data');
            state.all = list.map(function (v) {
                return {
                    name: v.name || '',
                    father: v.father || '',
                    phone: v.phone || '',
                    session: v.session || '',
                    grade: v.grade || '',
                    muhatamim: v.muhatamim || '',
                    students: v.students || '',
                    district: v.district || '',
                    thana: v.thana || '',
                    union: v.union || '',
                    village: v.village || '',
                    hay: nz([v.name, v.father, v.phone, v.village, v.union, v.thana, v.district,
                             v.session, v.grade, v.muhatamim, v.students].join(' ')),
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

        state.rows.sort(function (a, b) {
            return (gradeRank(a.grade) - gradeRank(b.grade)) || sortBn(a.name, b.name);
        });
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

        els.body.innerHTML = pageRows.map(function (r, idxOf) {
            var info = IS_MADRASA
                ? '<td data-label="মুহাতামিম">' + (r.muhatamim ? esc(r.muhatamim) : '<span class="fz-empty">—</span>') + '</td>' +
                  '<td data-label="ছাত্র সংখ্যা">' + (r.students ? esc(bengaliNum(r.students)) : '<span class="fz-empty">—</span>') + '</td>'
                : '<td data-label="শিক্ষাবর্ষ">' + (r.session ? esc(r.session) : '<span class="fz-empty">—</span>') + '</td>' +
                  '<td data-label="দাওরা/ইফতা">' + (r.grade ? esc(r.grade) : '<span class="fz-empty">—</span>') + '</td>';

            return '<tr>' +
                '<td data-label="নাম"><div class="fz-name">' + esc(r.name) + '</div>' +
                    (r.father ? '<div class="fz-num">পিতা: ' + esc(r.father) + '</div>' : '') + '</td>' +
                '<td data-label="ফোন">' + phoneCell(r.phone) + '</td>' +
                info +
                '<td class="fz-addr" data-label="ঠিকানা">' + (addressOf(r) ? esc(addressOf(r)) : '<span class="fz-empty">—</span>') + '</td>' +
                '<td class="fz-fix" data-label="সংশোধন">' +
                    '<button type="button" class="fz-report" data-idx="' + (start + idxOf) + '">✏️ সংশোধন</button>' +
                '</td>' +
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
                '<td>' + esc(r.father) + '</td><td>' + esc(phoneList(r.phone).join(' / ')) + '</td>' +
                (IS_MADRASA
                    ? '<td>' + esc(r.muhatamim) + '</td><td>' + esc(bengaliNum(r.students)) + '</td>'
                    : '<td>' + esc(r.session) + '</td><td>' + esc(r.grade) + '</td>') +
                '<td>' + esc(addressOf(r)) + '</td></tr>';
        }).join('');

        els.printArea.innerHTML = head +
            '<table><thead><tr><th>ক্রম</th><th>নাম</th><th>পিতা</th><th>ফোন</th>' +
            (IS_MADRASA ? '<th>মুহাতামিম</th><th>ছাত্র সংখ্যা</th>'
                        : '<th>শিক্ষাবর্ষ</th><th>দাওরা/ইফতা</th>') +
            '<th>ঠিকানা</th></tr></thead><tbody>' +
            rows + '</tbody></table>';

        window.print();
    }

    /* ---------------- সংশোধনের আবেদন ---------------- */
    // যে কেউ (ফুজালা বা তাঁদের আত্মীয়) ভুল তথ্য দেখলে আবেদন পাঠাতে পারে।
    // আবেদন Firestore-এর fuzala_corrections কালেকশনে জমা হয়; পড়া ও
    // নিষ্পত্তি শুধু অ্যাডমিন প্যানেল (portal/fuzala.html) থেকে হয়।

    var reportRec = null;
    var reportMode = 'fix'; // 'fix' = সংশোধন, 'add' = নতুন তথ্য যোগ

    function modal() { return document.getElementById('fzrOverlay'); }

    function ensureModal() {
        if (modal()) return;

        var d = document.createElement('div');
        d.id = 'fzrOverlay';
        d.className = 'fzr-overlay';
        d.innerHTML =
            '<div class="fzr-box" role="dialog" aria-modal="true" aria-labelledby="fzrTitle">' +
                '<h3 id="fzrTitle">✏️ তথ্য সংশোধনের আবেদন</h3>' +
                '<p class="fzr-sub" id="fzrSub">তালিকায় তথ্যে ভুল থাকলে নিচে লিখে জানান। কর্মকর্তা যাচাই করে সংশোধন করবেন।</p>' +
                '<div class="fzr-rec" id="fzrRec"></div>' +
                '<div id="fzrFixBox">' +
                    '<p class="fzr-hint">যেটি ভুল সেটি ঠিক করুন। একসাথে কয়েকটি তথ্যও বদলাতে পারেন। যেগুলো ঠিক আছে, সেগুলো হাতে লাগবে না।</p>' +
                    '<div id="fzrFixFields"></div>' +
                '</div>' +
                '<div id="fzrAddBox" style="display:none">' +
                    '<label for="fzrXName">নাম *</label>' +
                    '<input type="text" id="fzrXName" maxlength="120" placeholder="যার তথ্য যোগ করবেন তার নাম">' +
                    '<div class="fzr-row">' +
                        '<div><label for="fzrXFather">পিতা</label>' +
                            '<input type="text" id="fzrXFather" maxlength="120"></div>' +
                        '<div><label for="fzrXPhone">ফোন</label>' +
                            '<input type="text" id="fzrXPhone" maxlength="60" placeholder="01712345678"></div>' +
                    '</div>' +
                    '<div class="fzr-row">' +
                        '<div><label for="fzrXSession">শিক্ষাবর্ষ</label>' +
                            '<input type="text" id="fzrXSession" maxlength="60"></div>' +
                        '<div><label for="fzrXGrade">দাওরা / ইফতা</label>' +
                            '<input type="text" id="fzrXGrade" maxlength="60"></div>' +
                    '</div>' +
                    '<div class="fzr-row">' +
                        '<div><label for="fzrXDistrict">জেলা</label>' +
                            '<input type="text" id="fzrXDistrict" maxlength="60"></div>' +
                        '<div><label for="fzrXThana">থানা</label>' +
                            '<input type="text" id="fzrXThana" maxlength="60"></div>' +
                    '</div>' +
                    '<div class="fzr-row">' +
                        '<div><label for="fzrXUnion">ইউনিয়ন</label>' +
                            '<input type="text" id="fzrXUnion" maxlength="60"></div>' +
                        '<div><label for="fzrXVillage">গ্রাম</label>' +
                            '<input type="text" id="fzrXVillage" maxlength="60"></div>' +
                    '</div>' +
                '</div>' +
                '<label for="fzrMsg">সম্পর্কে বিস্তারিত (ঐচ্ছিক)</label>' +
                '<textarea id="fzrMsg" rows="2" maxlength="500" placeholder="যেমন: এই নম্বরটি এখন আর চালু নেই"></textarea>' +
                '<div class="fzr-row">' +
                    '<div><label for="fzrName">আপনার নাম</label>' +
                        '<input type="text" id="fzrName" maxlength="60" placeholder="নাম (ঐচ্ছিক)"></div>' +
                    '<div><label for="fzrPhone">আপনার ফোন *</label>' +
                        '<input type="tel" id="fzrPhone" inputmode="numeric" maxlength="15" placeholder="01712345678"></div>' +
                '</div>' +
                '<input type="text" id="fzrTrap" class="fzr-trap" tabindex="-1" autocomplete="off" aria-hidden="true">' +
                '<p class="fzr-status" id="fzrStatus" style="display:none"></p>' +
                '<div class="fzr-actions">' +
                    '<button type="button" class="fzr-btn fzr-cancel" id="fzrClose">বাতিল</button>' +
                    '<button type="button" class="fzr-btn fzr-save" id="fzrSave">আবেদন পাঠান</button>' +
                '</div>' +
            '</div>';
        document.body.appendChild(d);

        d.addEventListener('click', function (e) { if (e.target === d) closeModal(); });
        document.getElementById('fzrClose').addEventListener('click', closeModal);
        document.getElementById('fzrSave').addEventListener('click', sendRequest);
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && modal()) closeModal();
        });
    }

    function setStatus(text, isErr) {
        var s = document.getElementById('fzrStatus');
        s.style.display = '';
        s.className = 'fzr-status' + (isErr ? ' is-err' : ' is-ok');
        s.textContent = text;
    }

    function setMode() {
        var add = reportMode === 'add';
        document.getElementById('fzrFixBox').style.display = add ? 'none' : '';
        document.getElementById('fzrAddBox').style.display = add ? '' : 'none';
        document.getElementById('fzrTitle').textContent = add
            ? '➕ তালিকায় নতুন তথ্য যোগ করুন'
            : '✏️ তথ্য সংশোধনের আবেদন';
        document.getElementById('fzrSub').textContent = add
            ? 'যার তথ্য তালিকায় নেই, তাঁর তথ্য নিচে লিখে জানান। কর্মকর্তা যাচাই করে যোগ করবেন।'
            : 'যে তথ্যে ভুল আছে সেটি ঠিক করে লিখুন। একসাথে কয়েকটি তথ্যও বদলাতে পারেন। কর্মকর্তা যাচাই করে সংশোধন করবেন।';
    }

    function clearFields() {
        ['fzrMsg', 'fzrName', 'fzrPhone', 'fzrTrap',
         'fzrXName', 'fzrXFather', 'fzrXPhone', 'fzrXSession', 'fzrXGrade',
         'fzrXDistrict', 'fzrXThana', 'fzrXUnion', 'fzrXVillage'
        ].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.value = '';
        });
        var s = document.getElementById('fzrStatus');
        s.style.display = 'none';
        var save = document.getElementById('fzrSave');
        save.disabled = false;
        save.textContent = 'আবেদন পাঠান';
    }

    function openAdd() {
        ensureModal();
        reportRec = null;
        reportMode = 'add';
        setMode();
        clearFields();
        document.getElementById('fzrRec').innerHTML = '';

        modal().classList.add('is-on');
        document.body.classList.add('fzr-lock');
        document.getElementById('fzrXName').focus();
    }

    function openReport(r) {
        ensureModal();
        reportRec = r;
        reportMode = 'fix';
        setMode();

        document.getElementById('fzrRec').innerHTML =
            '<b>' + esc(r.name) + '</b>' +
            (r.father ? '<span>পিতা: ' + esc(r.father) + '</span>' : '') +
            (r.phone ? '<span>ফোন: ' + esc(fmtPhone(r.phone)) + '</span>' : '') +
            (addressOf(r) ? '<span>' + esc(addressOf(r)) + '</span>' : '');

        clearFields();

        // প্রতিটি ঘরে এখনকার তথ্য বসানো থাকে — যে ঘর বদলাবেন শুধু সেই ঘরই পরিবর্তন ধরা হবে
        var box = document.getElementById('fzrFixFields');
        box.innerHTML = FIX_FIELDS.map(function (f) {
            return '<label for="fzrE_' + f[0] + '">' + f[1] + '</label>' +
                '<input type="text" class="fzr-edit" id="fzrE_' + f[0] + '" data-f="' + f[0] +
                '" maxlength="120" value="' + esc(r[f[0]] || '') + '">';
        }).join('');

        modal().classList.add('is-on');
        document.body.classList.add('fzr-lock');
        document.getElementById('fzrMsg').focus();
    }

    function closeModal() {
        var m = modal();
        if (m) m.classList.remove('is-on');
        document.body.classList.remove('fzr-lock');
    }

    function rateLimited() {
        var last = 0;
        try { last = Number(localStorage.getItem('fzrLast') || 0); } catch (e) {}
        if (last && Date.now() - last < 60000) {
            setStatus('এক মিনিট পর আবার আবেদন পাঠাতে পারবেন।', true);
            return true;
        }
        return false;
    }

    // নতুন তথ্য যোগের আবেদন
    function sendAdd() {
        var v = function (id) { return (document.getElementById(id).value || '').trim(); };
        var xName = v('fzrXName');
        var xPhone = v('fzrXPhone');
        var msg = v('fzrMsg');
        var name = v('fzrName');
        var phone = digitsOf(v('fzrPhone')).replace(/\D/g, '');
        var save = document.getElementById('fzrSave');

        if (document.getElementById('fzrTrap').value) return; // বট

        if (xName.length < 2) { setStatus('যার তথ্য যোগ করবেন, তাঁর নাম লিখুন।', true); return; }
        if (xPhone && !/^(01[3-9]\d{8})(,\s*01[3-9]\d{8})*$/.test(xPhone)) {
            setStatus('সঠিক মোবাইল নম্বর লিখুন (যেমন: 01712345678)।', true);
            return;
        }
        if (!/^01[3-9]\d{8}$/.test(phone)) {
            setStatus('আপনার ১১ ডিজিটের মোবাইল নম্বর লিখুন (যেমন: 01712345678)।', true);
            return;
        }
        if (rateLimited()) return;

        if (typeof db === 'undefined' || !db) {
            setStatus('আবেদন পাঠানো যাচ্ছে না। ইন্টারনেট দেখে আবার চেষ্টা করুন।', true);
            return;
        }

        save.disabled = true;
        save.textContent = 'পাঠানো হচ্ছে…';

        db.collection('fuzala_corrections').add({
            coll: COLL,
            recName: xName,
            recPhone: xPhone,
            recAddress: [v('fzrXVillage'), v('fzrXUnion'), v('fzrXThana'), v('fzrXDistrict')]
                .filter(Boolean).join(', '),
            field: 'new',
            newValue: xName,
            xName: xName,
            xFather: v('fzrXFather'),
            xPhone: xPhone,
            xSession: v('fzrXSession'),
            xGrade: v('fzrXGrade'),
            xDistrict: v('fzrXDistrict'),
            xThana: v('fzrXThana'),
            xUnion: v('fzrXUnion'),
            xVillage: v('fzrXVillage'),
            message: msg,
            senderName: name,
            senderPhone: phone,
            status: 'pending',
            submittedAt: firebase.firestore.FieldValue.serverTimestamp()
        }).then(function () {
            try { localStorage.setItem('fzrLast', String(Date.now())); } catch (e) {}
            setStatus('✓ আপনার তথ্য জমা হয়েছে। কর্মকর্তা যাচাই করে তালিকায় যোগ করবেন।', false);
            save.textContent = 'পাঠানো হয়েছে';
            setTimeout(closeModal, 3000);
        }).catch(function (e) {
            console.error(e);
            save.disabled = false;
            save.textContent = 'আবেদন পাঠান';
            setStatus((e && e.code === 'permission-denied')
                ? 'আবেদন জমা নেওয়া যাচ্ছে না। সরাসরি অফিসে জানান।'
                : 'আবেদন পাঠাতে সমস্যা হয়েছে। ইন্টারনেট দেখে আবার চেষ্টা করুন।', true);
        });
    }

    function sendRequest() {
        if (reportMode === 'add') { sendAdd(); return; }
        if (!reportRec) return;

        var msg = (document.getElementById('fzrMsg').value || '').trim();
        var name = (document.getElementById('fzrName').value || '').trim();
        var phone = digitsOf(document.getElementById('fzrPhone').value).replace(/\D/g, '');
        var save = document.getElementById('fzrSave');

        if (document.getElementById('fzrTrap').value) return; // বট

        // যে ঘরগুলো বদলানো হয়েছে (আগের তথ্যের সাথে না মিললে) শুধু সেগুলোই পাঠাই
        var changes = {};
        FIX_FIELDS.forEach(function (f) {
            var el = document.getElementById('fzrE_' + f[0]);
            if (!el) return;
            var nv = String(el.value || '').trim();
            var ov = String(reportRec[f[0]] || '').trim();
            if (nv !== ov) changes[f[0]] = nv;
        });

        var keys = Object.keys(changes);
        if (!keys.length) {
            if (msg.length < 5) {
                setStatus('যে তথ্যটি বদলাতে চান সেটি ঠিক করে লিখুন বা নিচে বিস্তারিত লিখুন।', true);
                return;
            }
            changes.other = msg;
            keys = ['other'];
        }

        if (changes.name !== undefined && changes.name.length < 2) {
            setStatus('নাম কমপক্ষে ২ অক্ষরের হতে হবে।', true);
            return;
        }

        if (changes.phone) {
            var parts = String(changes.phone).split(/[^\d]+/).filter(Boolean);
            var bad = parts.find(function (p) { return p.length < 10 || p.length > 12; });
            if (bad) {
                setStatus('সঠিক মোবাইল নম্বর লিখুন (যেমন: 01712345678)। একাধিক হলে কমা দিয়ে লিখুন।', true);
                return;
            }
            changes.phone = parts.join(', ');
        }

        if (!/^01[3-9]\d{8}$/.test(phone)) {
            setStatus('আপনার ১১ ডিজিটের মোবাইল নম্বর লিখুন (যেমন: 01712345678)।', true);
            return;
        }

        if (rateLimited()) return;

        if (typeof db === 'undefined' || !db) {
            setStatus('আবেদন পাঠানো যাচ্ছে না। ইন্টারনেট দেখে আবার চেষ্টা করুন।', true);
            return;
        }

        save.disabled = true;
        save.textContent = 'পাঠানো হচ্ছে…';

        db.collection('fuzala_corrections').add({
            coll: COLL,
            recName: reportRec.name || '',
            recPhone: reportRec.phone || '',
            recAddress: addressOf(reportRec),
            field: keys.length > 1 ? 'multi' : keys[0],
            newValue: (String(changes[keys[0]] || '').trim() || '—'),
            changes: changes,
            message: msg,
            senderName: name,
            senderPhone: phone,
            status: 'pending',
            submittedAt: firebase.firestore.FieldValue.serverTimestamp()
        }).then(function () {
            try { localStorage.setItem('fzrLast', String(Date.now())); } catch (e) {}
            document.getElementById('fzrRec').innerHTML = '';
            document.getElementById('fzrFixFields').innerHTML = '';
            document.getElementById('fzrMsg').value = '';
            document.getElementById('fzrName').value = '';
            document.getElementById('fzrPhone').value = '';
            setStatus('✓ আপনার আবেদন জমা হয়েছে। কর্মকর্তা যাচাই করে সংশোধন করবেন।', false);
            save.textContent = 'পাঠানো হয়েছে';
            setTimeout(closeModal, 2600);
        }).catch(function (e) {
            console.error(e);
            save.disabled = false;
            save.textContent = 'আবেদন পাঠান';
            setStatus((e && e.code === 'permission-denied')
                ? 'আবেদন জমা নেওয়া যাচ্ছে না। সরাসরি অফিসে জানান।'
                : 'আবেদন পাঠাতে সমস্যা হয়েছে। ইন্টারনেট দেখে আবার চেষ্টা করুন।', true);
        });
    }

    /* ---------------- ইভেন্ট ---------------- */

    // শাখা মাদ্রাসার শিক্ষাবর্ষ ফিল্টার লাগে না
    if (IS_MADRASA && els.session && els.session.parentNode) {
        els.session.parentNode.style.display = 'none';
    }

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

        var addBtn = document.getElementById('fzAddBtn');
        if (addBtn) addBtn.addEventListener('click', openAdd);

    els.body.addEventListener('click', function (e) {
        var b = e.target.closest('.fz-report');
        if (!b) return;
        var r = state.rows[Number(b.getAttribute('data-idx'))];
        if (r) openReport(r);
    });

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
