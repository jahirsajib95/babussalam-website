/* ═══════════════════════════════════════════
   জামিয়া বাবুস সালাম — মেইন স্ক্রিপ্ট
   ═══════════════════════════════════════════ */

// পেজটি সাইট-রুট থেকে কত স্তর গভীরে তার ভিত্তিতে BASE পাথ বের করা
// (রুট: ``./``, এক স্তরের ফোল্ডার যেমন ``/institutional/about.html``: ``../``)
function getBasePath() {
    var parts = window.location.pathname.split('/').filter(function (part) {
        return part !== '';
    });
    if (parts.length && /\.html?$/.test(parts[parts.length - 1])) parts.pop();
    return parts.length ? new Array(parts.length + 1).join('../') : './';
}

var BASE = getBasePath();

/* ═══════════════════════════════════════════
   সাইট চালু / বন্ধ
   অ্যাডমিন প্যানেলের বাটন fuzala_public/site ডকুমেন্টে অবস্থা লেখে।
   এখানে সেটি পড়া হয়; বন্ধ থাকলে পুরো পেজের উপর বার্তা দেখানো হয়।
   ═══════════════════════════════════════════ */
var SITE_STATE_URL = 'https://firestore.googleapis.com/v1/projects/babussalam-accounts' +
    '/databases/(default)/documents/fuzala_public/site' +
    '?key=AIzaSyBU3qlE4NbLWaTdCdF9jmIRzxPnn3rWCI8';

function checkSiteState() {
    if (!window.fetch) return;
    fetch(SITE_STATE_URL, { cache: 'no-store' })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (doc) {
            var f = doc && doc.fields;
            if (!f || !f.enabled || f.enabled.booleanValue !== false) return;
            showSiteClosed((f.message && f.message.stringValue) || '');
        })
        .catch(function () { /* ইন্টারনেট না থাকলে সাইট আগের মতোই চলবে */ });
}

function showSiteClosed(msg) {
    if (document.getElementById('siteClosed')) return;

    var host = document.body || document.documentElement;

    var box = document.createElement('div');
    box.id = 'siteClosed';
    box.setAttribute('style',
        'position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483000;' +
        'background:#0F5132;color:#fff;display:flex;align-items:center;' +
        'justify-content:center;padding:24px;text-align:center;');

    var inner = document.createElement('div');
    inner.setAttribute('style', 'max-width:640px;width:100%;');

    var logo = document.createElement('div');
    logo.setAttribute('style', 'font-size:2.6rem;line-height:1;margin-bottom:16px;');
    logo.textContent = '\uD83D\uDD4C';

    var text = document.createElement('p');
    text.setAttribute('style',
        'font-family:"SolaimanLipi","Noto Sans Bengali",Arial,sans-serif;' +
        'font-size:1.15rem;line-height:1.9;font-weight:600;margin:0;' +
        'white-space:pre-wrap;word-break:break-word;');
    text.textContent = msg || 'সাইটটি এখন বন্ধ আছে।';

    inner.appendChild(logo);
    inner.appendChild(text);
    box.appendChild(inner);
    host.appendChild(box);
    document.body.style.overflow = 'hidden';
}

checkSiteState();

document.addEventListener('DOMContentLoaded', function () {
    // ১. সব পেজে অটোমেটিক ফেভিকন (ট্যাবের লোগো) সেট করা
    setAutoFavicon();

    // ২. হেডার ও ফুটার লোড করা
    loadPart('header-placeholder', BASE + 'includes/header.html', initMenu);
    loadPart('footer-placeholder', BASE + 'includes/footer.html', initBackToTop);
});

// 🌟 অটো-ফেভিকন সেট করার ফাংশন
function setAutoFavicon() {
    var favicon = document.querySelector("link[rel*='icon']");
    if (!favicon) {
        favicon = document.createElement('link');
        favicon.setAttribute('rel', 'shortcut icon');
        document.head.appendChild(favicon);
    }
    favicon.setAttribute('type', 'image/png');
    // BASE পাথ অনুযায়ী অটোমেটিক সঠিক লোগো নিয়ে নেবে (যেমন: ./images/logo.png বা ../images/logo.png)
    // ছোট ৬৪px ফেভিকন (আগে এখানে ৬৬ KB-র মূল লোগো সেট হতো)
    favicon.setAttribute('href', BASE + 'images/favicon.png');
}

// হেডার/ফুটার লোড করার ফাংশন
// হেডার ও ফুটার এখন বিল্ড-টাইমে প্রতিটি পেজে ইনলাইন করা থাকে
// (scripts/inline-includes.js) — তাই সাধারণত কোনো fetch লাগে না।
// ইনলাইন না করা নতুন পেজের জন্য পুরোনো fetch পথটা ব্যাকআপ হিসেবে থাকল।
function loadPart(id, file, callback) {
    var box = document.getElementById(id);
    if (!box) return;

    if (box.firstElementChild) {
        if (callback) callback();
        return;
    }

    fetch(file)
        .then(function (res) {
            if (!res.ok) throw new Error('not found');
            return res.text();
        })
        .then(function (html) {
            box.innerHTML = html.split('{{BASE}}').join(BASE);
            if (callback) callback();
        })
        .catch(function () {
            box.innerHTML =
                '<div style="background:#FFF3CD;color:#856404;padding:14px;text-align:center;font-size:14px;">' +
                '⚠️ মেনু লোড হয়নি। ফাইলটি <b>Live Server</b> দিয়ে চালান।' +
                '</div>';
        });
}

// মেনু সিস্টেম
function initMenu() {
    var toggle = document.getElementById('menuToggle');
    var menu = document.getElementById('navMenu');
    var overlay = document.getElementById('navOverlay');
    var close = document.getElementById('navClose');

    function openMenu() {
        if (menu) menu.classList.add('active');
        if (overlay) overlay.classList.add('active');
        document.body.style.overflow = 'hidden';
    }

    function closeMenu() {
        if (menu) menu.classList.remove('active');
        if (overlay) overlay.classList.remove('active');
        document.body.style.overflow = '';
    }

    if (toggle) toggle.addEventListener('click', openMenu);
    if (close) close.addEventListener('click', closeMenu);
    if (overlay) overlay.addEventListener('click', closeMenu);

    // সাবমেনু খোলা-বন্ধ
    var titles = document.querySelectorAll('.nav-section-title');
    for (var i = 0; i < titles.length; i++) {
        titles[i].addEventListener('click', function () {
            var sub = this.nextElementSibling;
            var wasOpen = this.classList.contains('open');

            var allTitles = document.querySelectorAll('.nav-section-title');
            var allSubs = document.querySelectorAll('.nav-submenu');
            for (var j = 0; j < allTitles.length; j++) allTitles[j].classList.remove('open');
            for (var k = 0; k < allSubs.length; k++) allSubs[k].classList.remove('open');

            if (!wasOpen && sub) {
                this.classList.add('open');
                sub.classList.add('open');
            }
        });
    }

    // লিংকে ক্লিক করলে মেনু বন্ধ
    var links = document.querySelectorAll('.nav-submenu a, .nav-link-single');
    for (var m = 0; m < links.length; m++) {
        links[m].addEventListener('click', closeMenu);
    }

    highlightActive();
}

// পথ তুলনার জন্য সরল রূপ: শেষের `/` আর `index.html` বাদ
function normPath(p) {
    p = String(p || '').replace(/\/+$/, '');
    p = p.replace(/\/index\.html?$/i, '');
    try { p = decodeURIComponent(p); } catch (e) {}
    return p.toLowerCase();
}

// বর্তমান পেজ হাইলাইট
// পুরো পথ মিলিয়ে দেখি, শুধু ফাইলের নাম নয় — নইলে `/fuzala/index.html` আর
// `/scholars/index.html` দুটোই হোমপেজে সিলেক্ট হয়ে যেত।
function highlightActive() {
    var here = normPath(window.location.pathname);
    var links = document.querySelectorAll('.nav-menu a');

    for (var i = 0; i < links.length; i++) {
        var href = links[i].getAttribute('href') || '';
        if (!href || href.charAt(0) === '#') continue;

        var linkPath;
        try { linkPath = normPath(new URL(href, window.location.href).pathname); }
        catch (e) { linkPath = normPath(href); }

        if (linkPath && linkPath === here) {
            links[i].style.background = '#C8E6C9';
            links[i].style.color = '#0F5132';
            links[i].style.fontWeight = '700';

            var sub = links[i].closest ? links[i].closest('.nav-submenu') : null;
            if (sub) {
                sub.classList.add('open');
                if (sub.previousElementSibling) {
                    sub.previousElementSibling.classList.add('open');
                }
            }
        }
    }
}

// ব্যাক টু টপ
function initBackToTop() {
    var btn = document.getElementById('backToTop');
    if (!btn) return;

    window.addEventListener('scroll', function () {
        if (window.scrollY > 300) btn.classList.add('visible');
        else btn.classList.remove('visible');
    });

    btn.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
}

// একাউন্ট নম্বর কপি (অনুদান পেজে ব্যবহৃত)
function copyText(text, btn) {
    var done = function () {
        var old = btn.innerHTML;
        btn.innerHTML = '✅ কপি হয়েছে!';
        btn.style.background = '#198754';
        setTimeout(function () {
            btn.innerHTML = old;
            btn.style.background = '';
        }, 2000);
    };

    if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(done).catch(function () { fallback(); });
    } else {
        fallback();
    }

    function fallback() {
        var inp = document.createElement('input');
        inp.value = text;
        document.body.appendChild(inp);
        inp.select();
        document.execCommand('copy');
        document.body.removeChild(inp);
        done();
    }
}

// নোটিশ ফিল্টার (নোটিশ পেজে ব্যবহৃত)
function filterNotice(type, btn) {
    var tabs = document.querySelectorAll('.notice-tab');
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.remove('active');
    btn.classList.add('active');

    var cards = document.querySelectorAll('[data-notice-type]');
    for (var j = 0; j < cards.length; j++) {
        if (type === 'all' || cards[j].getAttribute('data-notice-type') === type) {
            cards[j].style.display = 'block';
        } else {
            cards[j].style.display = 'none';
        }
    }
}

// চ্যাটবট স্ক্রিপ্ট অটোমেটিক ইনজেক্ট করা
const chatbotScript = document.createElement("script");
chatbotScript.src = BASE + "chatbot.js";
document.body.appendChild(chatbotScript);